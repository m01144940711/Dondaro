// DONDARO — Cloudflare Worker (trial, local build, not deployed by this code).
// نفس قواعد نسخة server.py حرفيًا: مدن 8، مباني 10، بداية مستوى 1
// و10000 فلوس و10 هيبة، تطوير 500×المستوى، تدريب 100×العدد في مبنى
// الفرقة فقط، سيناريوهات 3 بنتائج مبهمة قبل الاختيار، دخل متراكم
// بحد 120 دقيقة، مستوى = min(60, 1 + prestige//20)، تحالفات من 35.
// التخزين: D1 binding باسم DB لبيانات اللاعبين والصدارة (اتساق قوي)،
// وKV binding باسم DONDARO_KV للصور فقط: img:<id> (webp) / img:cover (jpg).
// ملحوظة مختبرة حيًا: KV وحده فقد تحديثات متتالية بسبب الاتساق النهائي،
// فانتقلت بيانات اللاعبين إلى D1.

import { embeddedUnitImage, embeddedLegacyAsset, embeddedCollectibleImage } from "./unit-images.js";

// مدينة واحدة فقط بقرار محمد: المصدر المركزي الوحيد لاسم المدينة،
// وWORLD_INFO والتسجيل واللاعبون القدامى كلهم يرجعون له.
const CITY = "فيرونا نوار";

// إعادة صياغة التجنيد بقرار محمد: قوات تتجند بأعداد وتدريب مجمع فقط
// الدراجون والمرتزقة. جنود العائلة ملغيون نهائيًا ومفيش تجنيد سائقين.
// الحراس والقناصة وحراس الميناء ومشغلو الاتصالات والهاكر يقدمون على
// وظيفة بقبول/رفض (APPLICANT_ROLES تحت). وباقي الشخصيات فريدة بكروت
// فقط بلا خانات تدريب.
const BUILDINGS = [
  { id: "palace", unlock_level: 1, implemented: true, development_enabled: true, name: "قصر زعيم المافيا", income: 300, units: [], max_level: 50,
    staff: ["الزعيم دون أدريان", "فيفيان كروس — السكرتيرة"] },
  { id: "training", unlock_level: 1, implemented: true, development_enabled: true, name: "منزل العائلة", income: 200, units: [],
    staff: ["الشخصيات الفريدة كلها — كروت بس بلا تجنيد"] },
  { id: "bikers", unlock_level: 1, implemented: true, development_enabled: true, name: "نادي الدراجين", income: 225,
    units: [
      { name: "الدراجين", image: "/img/unit-biker-riders.webp?v=1", cost: 100, tier: 1, power: 1, req: 1, icon: "🏍️" },
      { name: "دراجون هجوميون", image: "/img/unit-biker-attackers.webp?v=1", cost: 200, tier: 1, power: 2, req: 1, icon: "🔥" },
      { name: "صقور الأسفلت", image: "/img/unit-biker-asphalt-falcons.webp?v=1", cost: 350, tier: 2, power: 3, req: 2, icon: "🦅" },
      { name: "ذئاب الطريق", image: "/img/unit-biker-road-wolves.webp?v=1", cost: 500, tier: 2, power: 4, req: 2, icon: "🐺" },
      { name: "فرسان الليل", image: "/img/unit-biker-night-knights.webp?v=1", cost: 800, tier: 3, power: 6, req: 3, icon: "🌙" },
      { name: "أشباح المحركات", image: "/img/unit-biker-engine-ghosts.webp?v=1", cost: 1100, tier: 3, power: 8, req: 3, icon: "👻" },
      { name: "أسطورة الدراجين", image: "/img/unit-biker-legend.webp?v=1", cost: 1800, tier: 4, power: 12, req: 5, icon: "👑" },
      { name: "ملوك الأسفلت", image: "/img/unit-biker-asphalt-kings.webp?v=1", cost: 2500, tier: 4, power: 16, req: 5, icon: "⚜️" }],
    staff: ["روكو — زعيم الدراجين"] },
  { id: "mercenaries", unlock_level: 1, implemented: true, development_enabled: true, name: "مجمع المرتزقة", income: 275,
    units: [
      { name: "المرتزقة", image: "/img/unit-mercenary-mercenaries.webp?v=1", cost: 150, tier: 1, power: 1, req: 1, icon: "🪖" },
      { name: "قناصة مرتزقة", image: "/img/unit-mercenary-snipers.webp?v=1", cost: 300, tier: 1, power: 2, req: 1, icon: "🎯" },
      { name: "جنود الظل", image: "/img/unit-mercenary-shadow-soldiers.webp?v=1", cost: 500, tier: 2, power: 4, req: 2, icon: "🌑" },
      { name: "محترفو الاقتحام", image: "/img/unit-mercenary-breach-pros.webp?v=1", cost: 700, tier: 2, power: 5, req: 2, icon: "💥" },
      { name: "قناصة النخبة", image: "/img/unit-mercenary-elite-snipers.webp?v=1", cost: 1200, tier: 3, power: 8, req: 3, icon: "🔭" },
      { name: "فرقة العاصفة", image: "/img/unit-mercenary-storm-squad.webp?v=1", cost: 1600, tier: 3, power: 10, req: 3, icon: "⚡" },
      { name: "قوات العرش", image: "/img/unit-mercenary-throne-forces.webp?v=1", cost: 2600, tier: 4, power: 15, req: 5, icon: "👑" },
      { name: "الحرس الأسود", image: "/img/unit-mercenary-black-guard.webp?v=1", cost: 3600, tier: 4, power: 20, req: 5, icon: "🖤" }],
    staff: ["فيكتور الذئب — قائد المرتزقة"] },
  { id: "hospital", unlock_level: 1, implemented: true, development_enabled: true, name: "المستشفى", income: 150, units: [],
    staff: ["الدكتورة صوفيا", "كلارا مينديز — الممرضة"] },
  { id: "garage", unlock_level: 1, implemented: true, development_enabled: true, name: "المرآب", income: 175, units: [],
    staff: ["كايرو — سائق الهروب (شخصية فريدة، مفيش تجنيد سائقين)"] },
  { id: "range", unlock_level: 1, implemented: true, development_enabled: true, name: "ميدان الرماية", income: 215, units: [],
    staff: ["أناستازيا — مدربة القناصة"] },
  { id: "tower", unlock_level: 1, implemented: true, development_enabled: true, name: "برج الاتصالات", income: 240, units: [],
    staff: ["زيرو — الهاكر (شخصية فريدة)"] },
  { id: "casino", unlock_level: 1, implemented: true, development_enabled: true, name: "الكازينو", income: 500, units: [],
    staff: ["فاليريا — مديرة الكازينو", "الشيف"] },
  { id: "bank", unlock_level: 1, implemented: true, development_enabled: true, name: "البنك", income: 375, units: [],
    staff: ["ماركو — مدير البنك"] },
  { id: "port", unlock_level: 1, implemented: true, development_enabled: true, name: "الميناء", income: 450, units: [],
    staff: ["فيني — مسؤول الميناء", "برونو كوستا — حارس البوابة"] },
  { id: "police", unlock_level: 1, implemented: true, development_enabled: true, name: "قسم الشرطة", income: 0, units: [],
    staff: ["الضابط دييجو — قسم الشرطة"] },
  { id: "court", unlock_level: 1, implemented: true, development_enabled: true, name: "المحكمة", income: 0, units: [],
    staff: ["القاضي فولكوف — المحكمة"] },
  // v3.33 مباني الخريطة الطولية الجديدة: مقفولة بمستوى، دخل صفر،
  // بلا تطوير أو تدريب أو أي أثر اقتصادي لحد تفعيل وظائفها لاحقًا.
  { id: "training_center", unlock_level: 30, implemented: false, development_enabled: false, name: "مركز التدريب", income: 0, units: [], locked_until: 30, staff: [] },
  { id: "residence", unlock_level: 32, implemented: false, development_enabled: false, name: "المسكن", income: 0, units: [], locked_until: 32, staff: [] },
  { id: "heliport", unlock_level: 34, implemented: false, development_enabled: false, name: "مهبط الطائرات", income: 0, units: [], locked_until: 34, staff: [] },
  { id: "market", unlock_level: 36, implemented: false, development_enabled: false, name: "السوق", income: 0, units: [], locked_until: 36, staff: [] },
  { id: "workshop", unlock_level: 38, implemented: false, development_enabled: false, name: "ورشة السيارات", income: 0, units: [], locked_until: 38, staff: [] },
  { id: "fuel", unlock_level: 40, implemented: false, development_enabled: false, name: "محطة الوقود", income: 0, units: [], locked_until: 40, staff: [] },
  { id: "safehouse", unlock_level: 42, implemented: false, development_enabled: false, name: "البيت الآمن", income: 0, units: [], locked_until: 42, staff: [] },
  { id: "weapons", unlock_level: 44, implemented: false, development_enabled: false, name: "مخزن السلاح", income: 0, units: [], locked_until: 44, staff: [] },
  { id: "prison", unlock_level: 46, implemented: false, development_enabled: false, name: "السجن", income: 0, units: [], locked_until: 46, staff: [] },
  { id: "power", unlock_level: 48, implemented: false, development_enabled: false, name: "محطة الكهرباء", income: 0, units: [], locked_until: 48, staff: [] },
  { id: "station", unlock_level: 50, implemented: false, development_enabled: false, name: "محطة القطار", income: 0, units: [], locked_until: 50, staff: [] },
];

// المباني المنفذة وظيفيًا فقط تدخل المهام. مباني locked_until الحالية
// أماكن مستقبلية بلا وظيفة مفعلة بعد؛ بلوغ مستوى الفتح وحده لا يبدأ
// مهامها حتى تُنفذ وظيفتها وتُضاف هنا صراحة.
const FUNCTIONAL_BUILDING_IDS = new Set([
  "palace", "training", "bikers", "mercenaries", "hospital", "garage",
  "range", "tower", "casino", "bank", "port", "police", "court",
]);
// محرك الأهلية المركزي الوحيد لمهام التطوير وAPI التطوير.
// locked_until وحدها لا تكفي أبدًا: يلزم كتالوج + بلوغ unlock + فتح
// فعلي + وظيفة منفذة + تطوير مفعّل + قابلية تنفيذ من API (ليس حدًا أقصى).
function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function safeInteger(value, fallback = 0, min = null, max = null) {
  const n = finiteNumber(value);
  if (n === null) return fallback;
  let out = Math.floor(n);
  if (min !== null) out = Math.max(min, out);
  if (max !== null) out = Math.min(max, out);
  return out;
}
function normalizePlayerLevel(value) {
  return safeInteger(value, 1, 1, 60);
}
function resolveBuilding(input) {
  const id = typeof input === "string" ? input
    : input && typeof input === "object" ? input.id : null;
  return typeof id === "string" ? BUILDINGS.find((b) => b.id === id) || null : null;
}
function buildingUnlockLevel(building) {
  const b = resolveBuilding(building);
  return b ? safeInteger(b.unlock_level ?? b.locked_until, 1, 1, 60) : 1;
}
function buildingMaxLevel(building) {
  const b = resolveBuilding(building);
  return b ? safeInteger(b.max_level, 10, 1, 60) : 10;
}
function normalizeBuildingLevel(value) {
  // مستوى إرثي سليم فوق الحد الحالي لا يُخفَض صامتًا؛ التطوير الإضافي
  // وحده ممنوع، والعرض والدخل يظلان على القيمة المحفوظة السليمة.
  return safeInteger(value, 1, 1, null);
}
function buildingDevelopmentEligibility(buildingInput, playerLevelInput, buildingLevelInput) {
  const building = resolveBuilding(buildingInput);
  if (!building) return { eligible: false, reason: "not_in_catalog", unlock_level: 1, open: false };
  const playerLevel = normalizePlayerLevel(playerLevelInput);
  const buildingLevel = normalizeBuildingLevel(buildingLevelInput);
  const unlock = buildingUnlockLevel(building);
  const implemented = building.implemented === true && FUNCTIONAL_BUILDING_IDS.has(building.id);
  const developmentEnabled = building.development_enabled === true;
  const open = playerLevel >= unlock && implemented && developmentEnabled;
  if (playerLevel < unlock)
    return { eligible: false, reason: "unlock_not_reached", unlock_level: unlock, open: false };
  if (!implemented)
    return { eligible: false, reason: "not_implemented", unlock_level: unlock, open: false };
  if (!developmentEnabled)
    return { eligible: false, reason: "development_disabled", unlock_level: unlock, open: false };
  if (!open) return { eligible: false, reason: "not_open", unlock_level: unlock, open: false };
  if (buildingLevel >= buildingMaxLevel(building))
    return { eligible: false, reason: "max_level", unlock_level: unlock, open: true };
  return { eligible: true, reason: "eligible", unlock_level: unlock, open: true };
}
function buildingMissionReady(building, playerLevel, buildingLevel) {
  return buildingDevelopmentEligibility(building, playerLevel, buildingLevel).eligible;
}

// مصدر الحقيقة الوحيد لعرض حالة كل مبنى في الخريطة والكارت والمهام.
// locked تعني غير مفتوح فعليًا، سواء لم يبلغ اللاعب مستوى الفتح أو
// بلغته وظيفة المبنى غير منفذة/تطويره غير مفعّل. بلوغ المستوى وحده
// لا يجعل المبنى مفتوحًا ولا يعرض مستوى الفتح كأنه مستوى تطوير.
function buildingState(buildingInput, playerLevelInput, buildingLevelInput) {
  const building = resolveBuilding(buildingInput);
  const playerLevel = normalizePlayerLevel(playerLevelInput);
  const buildingLevel = normalizeBuildingLevel(buildingLevelInput);
  if (!building) {
    return {
      status: "locked_unimplemented", reason: "المبنى غير معروف أو غير منفذ وظيفيًا",
      unlock_level: 1, level_reached: false, implemented: false,
      development_enabled: false, open: false, locked: true, future: true,
      development_eligible: false, mission_ready: false,
      mission_eligibility: "not_in_catalog", display_level: null,
    };
  }
  const unlock = buildingUnlockLevel(building);
  const levelReached = playerLevel >= unlock;
  const implemented = building.implemented === true && FUNCTIONAL_BUILDING_IDS.has(building.id);
  const developmentEnabled = building.development_enabled === true;
  const open = levelReached && implemented && developmentEnabled;
  const eligibility = buildingDevelopmentEligibility(building, playerLevel, buildingLevel);
  const status = !levelReached ? "locked_level"
    : !implemented ? "locked_unimplemented"
    : !developmentEnabled ? "locked_development_disabled"
    : eligibility.reason === "max_level" ? "open_max_level"
    : "open";
  const reason = status === "locked_level" ? "يفتح عند مستوى " + unlock
    : status === "locked_unimplemented" ? "وصلت مستوى الفتح " + unlock + "، لكن وظيفة المبنى غير منفذة بعد"
    : status === "locked_development_disabled" ? "وظيفة المبنى موجودة لكن تطويره غير مفعّل بعد"
    : status === "open_max_level" ? "مفتوح ووصل أعلى مستوى تطوير"
    : "مفتوح ومنفذ وظيفيًا ومؤهل للتطوير";
  return {
    status, reason, unlock_level: unlock, level_reached: levelReached,
    implemented, development_enabled: developmentEnabled,
    open, locked: !open, future: !implemented,
    development_eligible: eligibility.eligible,
    mission_ready: eligibility.eligible,
    mission_eligibility: eligibility.reason,
    display_level: open ? buildingLevel : null,
  };
}

// السيناريوهات بالترتيب المتفق عليه من مصادر المشروع: فيني وفيفيان،
// ثم الحكيم وسط الحرب (قبول/رفض/قتل بعواقب scenarios.json)، ثم
// الخيانة والتفاوض وهجوم القصر وإنقاذ المستشفى وصفقة الكازينو ومحاكمة القاضي.
// النتائج لا تُعرض قبل القرار أبدًا — مبهمة كما طلب محمد.
const SCENARIOS = [
  { id: 1, title: "الزقاق الأول", from: "فيني", text: "يا زعيم، لقينا زقاق فاضي ينفع بداية. نبدأ منه ولا ندور على مكان أقوى؟", choices: ["نبدأ من الزقاق", "ندور على الأقوى"],
    effects: [{ prestige: 5, heat: -3, msg: "الزقاق بقى أول أرض لينا، والهيبة زادت والحرارة هديت" },
              { prestige: 2, heat: 5, msg: "دورت على الأقوى، الهيبة زادت بس الشرطة لمحتنا" }] },
  { id: 2, title: "اجتماع الليلة", from: "فيفيان كروس", text: "عندك اجتماع مع تاجر مهم الليلة. أجهز الحراسة ولا أخليها سرية؟", choices: ["جهزي الحراسة", "خليها سرية"],
    effects: [{ prestige: 5, heat: -3, msg: "الحراسة جهزت والاجتماع عدّى بأمان وهيبة" },
              { prestige: 2, heat: 5, msg: "السرية نجحت، بس الخطر كان قريب قوي" }] },
  { id: 3, title: "الحكيم وسط الحرب", from: "الحكيم", text: "الحرب بتكبر يا زعيم. اسمع نصيحتي قبل ما تتحرك.", choices: ["أقبل النصيحة", "أرفض النصيحة", "أقتله"],
    effects: [
      { prestige: 3, heat: -8, money: 1000, loyalty: 4,
        boss: "أقبل نصيحتك يا حكيم، هنهدّي الحرب ونحرك رجالتنا بحساب.",
        reply: "قرار الزعماء الكبار يا ابني.. الهدوء دلوقتي هيكسبك المدينة كلها.",
        msg: "قبلت نصيحة الحكيم: هيبة +3، حرارة الشرطة -8، دخل +1,000، ولاء العيلة +4" },
      { prestige: -2, heat: 6, money: -500, loyalty: -2,
        boss: "أرفض النصيحة، الحرب دي هتتحسم بقوتي مش بالانتظار.",
        reply: "اختيارك يا زعيم.. بس الحرب لما تشتد ما بترحمش حد.",
        msg: "رفضت نصيحة الحكيم: هيبة -2، حرارة الشرطة +6، دخل -500، ولاء العيلة -2" },
      { prestige: -5, heat: 15, money: -1500, loyalty: -5,
        boss: "انتهى كلامك يا حكيم.. اقتلوه.",
        reply: "الدم بيجيب دم يا زعيم، وأهلي مش هينسوا.",
        msg: "قتلت الحكيم: هيبة -5، حرارة الشرطة +15، دخل -1,500، ولاء العيلة -5، وفيه ثأر جاي" }] },
  { id: 4, title: "خيانة من الداخل", from: "ميا", text: "يا زعيم، فيه واحد من رجالتنا بيقابل عيلة منافسة في السر. أواجهه بالدليل ولا نراقبه بصمت؟", choices: ["واجهه بالدليل", "راقبه بصمت", "سامحه وادفع نصيبه"],
    effects: [{ prestige: 3, heat: 2, msg: "واجهته بالدليل فانهار واعترف، هيبتك ثبتت" },
              { prestige: 2, heat: -3, msg: "المراقبة كشفت الشبكة كلها بهدوء" },
              { money: -1000, prestige: 4, heat: -5, msg: "دفعت نصيبه وسامحته، الولاء رجع أقوى" }] },
  { id: 5, title: "تفاوض على الميزان", from: "ميا", text: "العيلة المنافسة عاوزة تقعد على الترابيزة وتقسم الأحياء. نتفاوض من قوة ولا نفرض شروطنا؟", choices: ["نتفاوض من قوة", "نفرض شروطنا", "نرفض القعدة"],
    effects: [{ prestige: 6, heat: -8, money: 2000, msg: "التفاوض جاب حي جديد وفلوس، والحرارة هديت" },
              { prestige: 4, heat: 8, msg: "فرضت شروطك، احترموك بس التوتر علي" },
              { prestige: 2, heat: 10, msg: "رفضت القعدة، الحرب الباردة بدأت" }] },
  { id: 6, title: "هجوم على القصر", from: "برونو كوستا", text: "يا زعيم، عربيات غريبة بتلف حوالين السور. نهاجمهم بره ولا نستناهم جوه ونعملهم كمين؟", choices: ["نهاجمهم بره", "كمين جوه السور"],
    effects: [{ prestige: 6, heat: 10, money: -800, msg: "الهجوم صدّهم بره، نصر مكلف بس هيبة كبيرة" },
              { prestige: 8, heat: 4, msg: "الكمين نجح، وقعوا في الفخ وهيبتك عليت" }] },
  { id: 7, title: "إنقاذ من المستشفى", from: "الدكتورة صوفيا", text: "واحد من رجالتنا محجوز في مستشفى المدينة والشرطة حاطة عينها عليه. نهرّبه الليلة ولا نسيبه لحد ما يخف؟", choices: ["نهرّبه الليلة", "نسيبه يخف"],
    effects: [{ prestige: 5, heat: 12, money: -1200, msg: "هربناه في عملية نظيفة، الرجالة عرفت إنك ما بتسيبش حد" },
              { prestige: -3, heat: -5, msg: "سيبته، الحرارة هديت بس الرجالة زعلت" }] },
  { id: 8, title: "صفقة الكازينو", from: "فاليريا", text: "رجل أعمال عاوز يشتري حصة في الكازينو بمبلغ كبير. نبيع حصة ولا نرفض ونفضل أصحاب المكان كله؟", choices: ["نبيع حصة", "نرفض ونكبر لوحدنا"],
    effects: [{ money: 8000, prestige: -2, heat: -4, msg: "بعت حصة ودخلت فلوس كبيرة، بس شريك جديد دخل اللعبة" },
              { prestige: 6, heat: 3, msg: "رفضت، الكازينو فضل بتاعك لوحدك وهيبتك عليت" }] },
  { id: 9, title: "محاكمة القاضي", from: "المحامي", text: "القاضي الجديد بيجهز ملف ضدنا يا زعيم. نوصل له برسالة ولا نلعبها قانوني ونكسب القضية؟", choices: ["نوصل له برسالة", "نلعبها قانوني"],
    effects: [{ money: -3000, heat: -15, prestige: 2, msg: "الرسالة وصلت والملف اتقفل، الحرارة نزلت جامد" },
              { prestige: 7, heat: 6, msg: "كسبت القضية في المحكمة، هيبة كبيرة والكل اتكلم عنك" }] },
  { id: 10, title: "حملة الشرطة", from: "الضابط دييجو", text: "يا زعيم، قيادة الشرطة مجهزة حملة على الحي الليلة وحرارة الشرطة عليت. نهدّي اللعب ونختفي ولا ندفع ونعدي؟", choices: ["نهدّي ونختفي", "ندفع ونعدي", "نواجه الحملة"],
    effects: [{ heat: -12, prestige: 2, msg: "اختفيتوا ليلة كاملة، الحملة عدت والحرارة نزلت" },
              { money: -2500, heat: -18, prestige: 3, msg: "دفعت والحملة اتلغت، الحرارة نزلت جامد" },
              { heat: 20, prestige: 8, money: -1500, msg: "واجهت الحملة وكسبت هيبة، بس حرارة الشرطة ولعت" }] },
  { id: 11, title: "جلسة المحكمة", from: "القاضي فولكوف", text: "يا زعيم، جلسة محاكمة واحد من رجالتك بكرة في المحكمة. نجهز محامي قوي ولا نتفاوض على حكم مخفف؟", choices: ["محامي قوي", "حكم مخفف", "شاهد يختفي"],
    effects: [{ money: -2000, prestige: 6, heat: -6, msg: "المحامي كسب القضية، هيبة كبيرة والحرارة نزلت" },
              { money: -1200, prestige: 2, heat: -10, msg: "حكم مخفف وغرامة، الملف اتقفل بهدوء" },
              { heat: 15, prestige: 4, msg: "الشاهد اختفى والقضية وقعت، بس الشرطة شكت فيك" }] },
];

// مقتنيات الزعيم — توازن v3.39 المعتمد من محمد («عدلي المتجر»):
// أسعار وحدود 5/7/10 ومستويات فتح وتكاليف ترقية صريحة من وثيقة
// التوازن النهائية. الشراء بالجواهر للأصول الكبيرة فقط، وكل التطوير
// بالفلوس فقط. هيبة الشراء والمراحل الكبرى فقط، بحد مساهمة +24
// مدى الحياة للاعب الجديد، مع حفظ ملكية ومستوى وهيبة اللاعبين الحاليين
// وعدم خفض أي مستوى إرثي فوق الحد الجديد.
const ITEM_PRESTIGE_CAP = 24;
const ITEM_BALANCE_VERSION = 2;
const ITEMS = [
  { id: "watch", name: "ساعة الدهب", price: 12000, prestige: 1, unlock_level: 1, max_level: 5,
    upgrade_costs: [2000, 2500, 3000, 3500], milestone_prestige: { 5: 1 },
    desc: "ساعة دهب خالص على معصم الزعيم، الوقت نفسه بيحترمه",
    level_desc: ["دهب أصفر سادة ومينا كريمي على جلد أسود", "مينا أسود لامع وعقارب دهب وحزام معدني", "إطار مرصع ألماس صغير وشعار عيلة محفور", "ياقوت أحمر حول المينا وسوار دهب عريض", "نسخة ملكية كاملة الألماس والياقوت على وسادة مخمل"] },
  { id: "gun", name: "المسدس الذهبي وخاتم العيلة", price: 20000, prestige: 1, unlock_level: 5, max_level: 5,
    upgrade_costs: [3000, 4000, 5000, 6000], milestone_prestige: { 5: 1 },
    desc: "مسدس مطلي بالدهب وخاتم العيلة، رمز السلطة والولاء",
    level_desc: ["مسدس مطلي دهب وخاتم دهب سادة على جلد أسود", "نقوش نباتية على المسدس وحجر عقيق في الخاتم", "مقبض أونيكس أسود وخاتم بياقوتة كبيرة", "ألماس على الزناد والإطار وختم عيلة بارز", "قطعة متحف ملكية في صندوق خشب ومخمل أحمر"] },
  { id: "horse", name: "الحصان العربي الأصيل", price: 30000, prestige: 2, unlock_level: 10, max_level: 5,
    upgrade_costs: [5000, 6000, 7000, 8500], milestone_prestige: { 5: 1 },
    desc: "حصان عربي أسود أصيل بسرج مدهّب في ساحة القصر",
    level_desc: ["حصان أسود بسرج جلد بني في إسطبل", "سرج مدهب ولجام فضي وغطاء أحمر", "درع صدر دهبي وزينة رأس مرصعة", "في ساحة قصر مع أعلام العيلة وخدم الإسطبل", "حصان ملكي بتاج زينة وعباءة مطرزة دهب"] },
  { id: "lion", name: "أسد القصر", price: 45000, prestige: 2, unlock_level: 15, max_level: 5,
    upgrade_costs: [7000, 9000, 10500, 13000], milestone_prestige: { 5: 1 },
    desc: "أسد مهيب رابض قدام القصر، محدش يقرب من البوابة",
    level_desc: ["أسد في حديقة قصر بلا زينة", "طوق جلد أسود بحلقة دهب", "طوق دهب عريض وعرش حجري صغير", "على بوابة قصر مع مشاعل وأعلام", "أسد الأسطورة على عرش رخام وإضاءة دهبية"] },
  { id: "car", name: "السيارة المصفحة", price: 70000, prestige: 2, unlock_level: 20, max_level: 7,
    upgrade_costs: [10000, 12000, 14000, 17000, 20500, 24500], milestone_prestige: { 4: 1, 7: 1 },
    desc: "سيارة فاخرة مصفحة ضد الرصاص، موكب الزعيم الرسمي",
    level_desc: ["سيدان سوداء مصفحة بزجاج داكن", "جنوط رياضية وخط فضي وصفائح أبواب ظاهرة", "ليموزين أطول وسقف بانوراما مصفح", "خطوط دهب وشعار عيلة على الباب وموكب صغير", "مقصورة جلد أحمر وبار داخلي يظهر من باب مفتوح", "جناح ملكي وإضاءة أرضية وحراسة دراجات حولها", "ليموزين العرش بدهب أسود وعلم عيلة وموكب كامل"] },
  { id: "heli", name: "الهليكوبتر", price: 140000, gem_price: 40, prestige: 2, unlock_level: 30, max_level: 7,
    upgrade_costs: [19500, 23500, 28000, 34000, 40500, 49000], milestone_prestige: { 4: 1, 7: 1 },
    desc: "هليكوبتر خاصة للتنقل فوق المدينة والهروب السريع",
    level_desc: ["هليكوبتر خاصة بيضاء على مهبط", "هيكل أسود لامع وخط دهبي", "مقصورة جلد وشاشات وشعار على الذيل", "نوافذ أكبر ومقاعد ملكية وطيار ومساعد", "منصة قصر مضيئة وحراسة أرضية", "تفاصيل دهب كاملة ودرج سجاد أحمر", "هليكوبتر العرش فوق المدينة ليلًا بموكب جوي"] },
  { id: "yacht", name: "اليخت الخاص", price: 240000, gem_price: 70, prestige: 3, unlock_level: 40, max_level: 10,
    upgrade_costs: [24000, 28000, 32500, 37500, 43500, 50500, 58500, 68000, 78500], milestone_prestige: { 4: 1, 7: 1, 10: 1 },
    desc: "يخت فاخر لاجتماعات البحر بعيد عن عيون الشرطة",
    level_desc: ["يخت أبيض بطابقين في ميناء", "هيكل أسود وخط دهبي وسطح شمسي", "ثلاثة طوابق وجاكوزي وطاقم ظاهر", "مهبط هليكوبتر صغير وصالة زجاجية", "مسبح خلفي وقارب سريع مرافق", "أجنحة ضيوف ومطعم مكشوف وإضاءة ليلية", "ميجا يخت بأربعة طوابق وشعار مضيء", "سينما ومكتبة وسبا تظهر في مقطع جانبي", "مرسى خاص وحراسة بحرية وحفلة على السطح", "يخت العرش الملكي بخمسة طوابق وعلم العيلة"] },
  { id: "plane", name: "الطيارة الخاصة", price: 450000, gem_price: 120, prestige: 3, unlock_level: 50, max_level: 10,
    upgrade_costs: [45000, 52000, 60500, 70000, 81500, 94500, 109500, 127000, 147500], milestone_prestige: { 4: 1, 7: 1, 10: 1 },
    desc: "طيارة خاصة بشعار العيلة، الزعيم يسافر كملك",
    level_desc: ["طيارة خاصة بيضاء على مدرج", "خط أسود ودهبي وشعار صغير على الذيل", "مقصورة جلد وطاولة اجتماعات", "جناح نوم وحمام رخام وطاقم ضيافة", "مكتب زعيم وشاشات وشعار كبير", "بار ومطبخ كامل وإضاءة ذهبية", "طيارة أطول بصالة مجلس وغرفتين", "مركز قيادة واتصالات وحراسة أرضية", "حظيرة ملكية وسجاد أحمر وموكب سيارات", "طيارة العرش بدهب أسود وعلم عيلة فوق السحاب"] },
];
const ITEM_BY_ID = Object.fromEntries(ITEMS.map((it) => [it.id, it]));
// هيبة الشراء في النظام القديم، لحساب مساهمة اللاعب الحالي عند الترحيل
// فقط؛ لا تُستخدم في أي شراء أو تطوير جديد.
const LEGACY_ITEM_PRESTIGE = { watch: 1, gun: 1, horse: 2, lion: 2, car: 2, heli: 3, yacht: 3, plane: 3 };
function itemImageLevel(item, level) {
  return Math.max(1, Math.min(item.max_level, safeInteger(level, 1, 1, 10)));
}
function itemImagePath(item, level) {
  return "/img/item-" + item.id + "-l" + itemImageLevel(item, level) + ".webp?v=42";
}
function normalizeItemsState(s) {
  const rawItems = Array.isArray(s.items) ? s.items : [];
  s.items = [...new Set(rawItems.filter((id) => typeof id === "string" && ITEM_BY_ID[id]))];
  const rawLevels = isPlainObject(s.item_levels) ? s.item_levels : {};
  s.item_levels = {};
  for (const id of s.items) s.item_levels[id] = safeInteger(rawLevels[id], 1, 1, 10);
  s.item_prestige_awards = isPlainObject(s.item_prestige_awards) ? s.item_prestige_awards : {};
  s.item_badges = Array.isArray(s.item_badges)
    ? [...new Set(s.item_badges.filter((x) => typeof x === "string"))] : [];
  if (s.item_balance_version !== ITEM_BALANCE_VERSION) {
    // ترحيل idempotent: الملكية والمستوى والهيبة الحالية ثابتة. المساهمة
    // التاريخية تُقدّر من قواعد النظام القديم (شراء + هيبة كل تطوير)
    // وتُسجل مرة واحدة؛ لو تجاوزت +24 لا يُخصم شيء ويُقفل الكسب الجديد.
    let historical = 0;
    for (const id of s.items) {
      historical += LEGACY_ITEM_PRESTIGE[id] || 0;
      historical += Math.max(0, s.item_levels[id] - 1);
      s.item_prestige_awards["buy:" + id] = true;
      for (const lvl of Object.keys(ITEM_BY_ID[id].milestone_prestige))
        if (s.item_levels[id] >= Number(lvl)) s.item_prestige_awards["upgrade:" + id + ":" + lvl] = true;
    }
    s.item_prestige_total = historical;
    s.item_balance_version = ITEM_BALANCE_VERSION;
  }
  s.item_prestige_total = safeInteger(s.item_prestige_total, 0, 0, null);
  s.item_prestige_cap = ITEM_PRESTIGE_CAP;
  s.item_legacy_levels = {};
  for (const id of s.items)
    if (s.item_levels[id] > ITEM_BY_ID[id].max_level) s.item_legacy_levels[id] = s.item_levels[id];
  return s;
}
function awardItemPrestige(s, key, desired, badge) {
  desired = safeInteger(desired, 0, 0, null);
  if (!desired || s.item_prestige_awards[key]) return { prestige: 0, gems: 0, badge: null };
  s.item_prestige_awards[key] = true;
  const granted = Math.max(0, Math.min(desired, ITEM_PRESTIGE_CAP - s.item_prestige_total));
  s.item_prestige_total += granted;
  let gems = 0, earnedBadge = null;
  if (granted < desired) {
    gems = 5;
    s.gems = safeInteger(s.gems, 0, 0, null) + gems;
    earnedBadge = badge;
    if (badge && !s.item_badges.includes(badge)) s.item_badges.push(badge);
  }
  return { prestige: granted, gems, badge: earnedBadge };
}

// شخصيات منزل العائلة بأسمائها الفعلية — منح المكافأة يخصم ويُحفظ.
const CHARACTERS = [
  { id: "don", name: "الزعيم دون أدريان", mission: "اجتماع قمة مع زعماء الأحياء", prestige: 3 },
  { id: "roco", name: "روكو", mission: "جولة دراجين في شوارع المدينة", prestige: 2 }, { id: "victor", name: "فيكتور الذئب", mission: "عملية مرتزقة سرية", prestige: 3 },
  { id: "sofia", name: "الدكتورة صوفيا", mission: "قافلة علاج لرجالة العائلة", prestige: 2 }, { id: "cairo", name: "كايرو", mission: "توصيلة سرية بلا أثر", prestige: 1 },
  { id: "anastasia", name: "أناستازيا", mission: "مراقبة قناصة من فوق الأسطح", prestige: 2 }, { id: "zero", name: "زيرو", mission: "اختراق شبكة المنافسين", prestige: 3 },
  { id: "vivian", name: "فيفيان كروس", mission: "صفقة اجتماعات مغلقة", prestige: 2 }, { id: "clara", name: "كلارا مينديز", mission: "رعاية مصابين العائلة", prestige: 1 },
  { id: "fini", name: "فيني", mission: "تفتيش شحنة الميناء", prestige: 1 }, { id: "bruno", name: "برونو كوستا", mission: "حراسة بوابة ليلية", prestige: 1 },
  { id: "chef", name: "الشيف", mission: "مأدبة ضيوف العائلة", prestige: 1 },
  { id: "valeria", name: "فاليريا", mission: "ليلة كازينو خاصة", prestige: 2 }, { id: "marco", name: "ماركو", mission: "تسوية حسابات البنك", prestige: 2 },
  { id: "diego", name: "الضابط دييجو", mission: "تحذير قبل حملة الشرطة", prestige: 2 },
  { id: "volkov", name: "القاضي فولكوف", mission: "جلسة محاكمة رجالة العائلة", prestige: 3 },
  { id: "lawyer", name: "المحامي أليخاندرو", mission: "كسب قضية رجالة العائلة", prestige: 3 },
  { id: "wise", name: "الحكيم", mission: "نصيحة حرب تقلب الموازين", prestige: 3 },
  { id: "giuseppe", name: "جوزيبي صاحب المحل", mission: "حماية محلات السوق الشعبي", prestige: 2 },
  { id: "silvano", name: "دون سيلفانو", mission: "تفاوض حدود الأحياء", prestige: 3 },
  { id: "renata", name: "المدام ريناتا", mission: "شراكة كازينوهات المدينة", prestige: 3 },
  { id: "gabriel", name: "جابرييل", mission: "اجتماع سري لتبادل معلومات المدينة", prestige: 3 },
  { id: "armsdealer", name: "تاجر السلاح", mission: "تأمين شحنة معدات للعائلة", prestige: 3 },
];
const REWARD_COST = 500;

// شجرة مهارات كل شخصية بقرار محمد: كل مبنى يتطور، ومهارات شخصياته
// تتطور بعد كل تطويرين للمبنى (مستوى مبنى 1/3/5/7/9 = رتبة مهارة
// 1..5). اللاعب يختار مهارة واحدة من اثنتين، والاختيار يثبت أسلوب
// الشخصية ويغير حواراتها ونتائجها. تطوير الشخصية والمهارة يرفع هيبة
// الزعيم (10..100) وقوته (0..100)، والقرارات الصح والخطأ تفضل ترفع
// وتنزل الهيبة والقوة بنزول بطيء.
const CHARACTER_BUILDINGS = {
  don: "palace", vivian: "palace", wise: "palace", silvano: "palace", gabriel: "palace",
  roco: "bikers", victor: "mercenaries", armsdealer: "mercenaries", sofia: "hospital", clara: "hospital",
  cairo: "garage", anastasia: "range", zero: "tower", valeria: "casino",
  chef: "casino", renata: "casino", marco: "bank", giuseppe: "bank",
  fini: "port", bruno: "port", diego: "police", volkov: "court", lawyer: "court",
};
// [اسم المهارة، نوع التأثير، وصف الأسلوب]
const SKILL_TREES = {
  don: [["قيادة الهيبة","prestige","حضور الزعيم يفرض الاحترام قبل الكلام"],["قبضة القوة","power","قرارات حاسمة ترفع قوة العائلة"]],
  vivian: [["دبلوماسية الصفقات","money","اجتماعات مغلقة تتحول لفلوس ونفوذ"],["شبكة الأسرار","loyalty","معلومات دقيقة تثبت ولاء الرجالة"]],
  wise: [["بصيرة الحرب","heat","تحذير مبكر يهدي حرارة الشرطة"],["حكمة الولاء","loyalty","نصيحة في وقتها تجمع العائلة"]],
  silvano: [["تفاوض الحدود","prestige","اتفاقات تحفظ الهيبة وتوسع النفوذ"],["ضغط المنافسين","power","رسائل قوة تردع الزعماء المنافسين"]],
  roco: [["حماية القوافل","money","قوافل آمنة ودخل ثابت من الشوارع"],["تحديات الدراجين","power","استعراض قوة يخوف أي منافس"]],
  victor: [["اقتحام محسوب","power","عمليات مرتزقة سريعة وحاسمة"],["حراسة صامتة","heat","حماية بلا ضجيج ولا حرارة"]],
  sofia: [["إنقاذ ميداني","loyalty","رجالة ترجع واقفة وولاؤها يكبر"],["قافلة علاج","money","علاج منظم يوفر فلوس ويكسب نفوذ"]],
  clara: [["رعاية سريعة","loyalty","مصابون يتعافون ويثقون في العائلة"],["دواء أرخص","money","تدبير الدواء بتكلفة أقل"]],
  cairo: [["هروب بلا أثر","heat","اختفاء سريع يبعد عيون الشرطة"],["توصيلات سرية","money","شحنات صغيرة بمكسب كبير"]],
  anastasia: [["مراقبة الأسطح","heat","عين قناصة تكشف الخطر قبل وصوله"],["ضربة رادعة","power","تهديد صامت يوقف المنافسين"]],
  zero: [["مسح السجلات","heat","تسجيلات تختفي وحرارة الشرطة تهدى"],["اختراق المنافسين","money","أسرار المنافسين تتحول لمكسب"]],
  valeria: [["ليالي الكازينو","money","زباين كبار ودخل أعلى كل ليلة"],["هيبة الصالة","prestige","حضور فخم يرفع اسم الزعيم"]],
  chef: [["مأدبة الزعماء","loyalty","عشاء يجمع الرجالة والضيوف"],["صفقات المائدة","money","اتفاقات مربحة على مائدة العائلة"]],
  renata: [["شراكة الكازينوهات","money","حصص وشراكات تدر دخلًا ثابتًا"],["نفوذ الصالونات","prestige","علاقات راقية ترفع الهيبة"]],
  marco: [["حسابات نظيفة","heat","فلوس مرتبة بعيد عن عيون الشرطة"],["قروض النفوذ","money","قروض محسوبة تكبر الدخل"]],
  giuseppe: [["حماية السوق","loyalty","أصحاب محلات يدفعون وهم مطمئنون"],["إتاوات منظمة","money","تحصيل هادئ ودخل منتظم"]],
  fini: [["شحنات الميناء","money","حاويات تمر بمكسب أكبر"],["جمارك هادئة","heat","تفتيش أقل وحرارة أهدى"]],
  bruno: [["حراسة البوابة","power","بوابة لا يقترب منها عدو"],["يقظة ليلية","loyalty","ورديات ثابتة ورجالة مطمئنة"]],
  diego: [["تهدئة الحرارة","heat","تحذير قبل الحملات وحرارة أقل"],["معلومات سرية","power","ملفات شرطة تمنح الزعيم قوة"]],
  volkov: [["أحكام مخففة","heat","قضايا تنتهي بهدوء وحرارة أقل"],["هيبة المحكمة","prestige","احترام قانوني يرفع اسم الزعيم"]],
  lawyer: [["درع قانوني","heat","دفاع قوي يهدي الشرطة والمحكمة"],["كسب القضايا","prestige","انتصارات قانونية ترفع الهيبة"]],
  gabriel: [["شبكة المعلومات","heat","أخبار المدينة تصل قبل تحرك الخصوم"],["نفوذ الصالونات","prestige","علاقات راقية ترفع اسم الزعيم"]],
  armsdealer: [["تجهيز العائلة","power","معدات جاهزة ترفع قوة الرجالة"],["توريد هادئ","heat","شحنات منظمة بعيدًا عن العيون"]],
};
const SKILL_MAX_RANK = 5;
function skillRecord(s, charId) {
  s.char_skills = s.char_skills && typeof s.char_skills === "object" ? s.char_skills : {};
  const rec = s.char_skills[charId] && typeof s.char_skills[charId] === "object"
    ? s.char_skills[charId] : {};
  return { branch: [0,1].includes(rec.branch) ? rec.branch : null,
           rank: safeInteger(rec.rank, 0, 0, SKILL_MAX_RANK) };
}
function skillMaxRankForBuilding(buildingLevel) {
  return Math.min(SKILL_MAX_RANK, Math.floor((normalizeBuildingLevel(buildingLevel) + 1) / 2));
}
function skillRequiredBuildingLevel(rank) { return 1 + (rank - 1) * 2; }
function skillCost(rank) { return 800 * rank; }
function skillView(s, ch) {
  const buildingId = CHARACTER_BUILDINGS[ch.id] || "training";
  const building = BUILDINGS.find((b) => b.id === buildingId);
  const buildingLevel = normalizeBuildingLevel((s.buildings || {})[buildingId]);
  const rec = skillRecord(s, ch.id);
  const nextRank = rec.rank + 1;
  return {
    character: ch.id, building: buildingId,
    building_name: building ? building.name : buildingId,
    building_level: buildingLevel, branch: rec.branch, rank: rec.rank,
    max_rank: SKILL_MAX_RANK,
    max_rank_by_building: skillMaxRankForBuilding(buildingLevel),
    next_rank: nextRank <= SKILL_MAX_RANK ? nextRank : null,
    required_building_level: nextRank <= SKILL_MAX_RANK ? skillRequiredBuildingLevel(nextRank) : null,
    next_cost: nextRank <= SKILL_MAX_RANK ? skillCost(nextRank) : null,
    unlocked: nextRank <= SKILL_MAX_RANK && buildingLevel >= skillRequiredBuildingLevel(nextRank),
    options: (SKILL_TREES[ch.id] || []).map(([name, effect, desc], i) => ({ branch: i, name, effect, desc })),
  };
}
function clampPower(v) {
  const n = finiteNumber(v);
  return n === null ? 0 : Math.max(0, Math.min(100, Math.round(n)));
}
function powerForState(s) {
  if (finiteNumber(s.power) !== null) return clampPower(s.power);
  let power = 10;
  for (const lvl of Object.values(s.char_levels || {}))
    power += Math.max(0, safeInteger(lvl, 1, 1, 10) - 1) * 2;
  for (const rec of Object.values(s.char_skills || {}))
    power += safeInteger(rec && rec.rank, 0, 0, SKILL_MAX_RANK) * 2;
  return clampPower(power);
}
function decisionPowerDelta(eff) {
  const p = eff.prestige || 0;
  if (p > 0) return Math.ceil(p / 2);
  if (p < 0) return -Math.ceil(Math.abs(p) / 2);
  return 0;
}
function applySkillToDialogue(s, charId, eff, choice) {
  const rec = skillRecord(s, charId);
  if (!rec.rank || rec.branch === null) return eff;
  const opt = (SKILL_TREES[charId] || [])[rec.branch];
  if (!opt) return eff;
  const [name, type] = opt;
  const good = choice < 2;
  if (type === "heat") eff.heat = (eff.heat || 0) - rec.rank;
  else if (type === "money") eff.money = (eff.money || 0) + (good ? 250 : 100) * rec.rank;
  else if (type === "loyalty") eff.loyalty = (eff.loyalty || 0) + rec.rank;
  else if (type === "prestige" && good) eff.prestige = (eff.prestige || 0) + 1;
  else if (type === "power") eff.power = (eff.power || 0) + rec.rank;
  eff.msg += " (مهارة «" + name + "» مستوى " + rec.rank + " غيّرت النتيجة)";
  eff.reply += " وبأسلوب «" + name + "» نفذتها بدقة أعلى يا زعيم.";
  return eff;
}
function skillStyleLine(s, charId) {
  const rec = skillRecord(s, charId);
  if (!rec.rank || rec.branch === null) return "";
  const opt = (SKILL_TREES[charId] || [])[rec.branch];
  return opt ? "\nبأسلوب «" + opt[0] + "» مستوى " + rec.rank + "، أنا جاهز أنفذ قرارك بدقة أعلى." : "";
}

// مكتبة حوارات واسعة بقرار محمد: 120 حوارًا، 6 لكل شخصية من 20 شخصية،
// كل شخصية بسياقها ورسائلها وأسلوبها. كل حوار رسالة واردة وأزرار قرار،
// والضغط يكتب رسالة الزعيم ويبعتها تلقائيًا ثم رد ونتيجة هيبة/حرارة/
// دخل/ولاء. مترابطة هندسيًا: محامي/قاضي/ضابط/حرارة (legal_shield)،
// سوق/إتاوات/دخل/هيبة (market_loyal)، ولاء/خيانة (حوار خيانة عند ولاء
// منخفض). كل فترة تُضاف حوارات جديدة للمكتبة وتدور تلقائيًا بالتسلسل.
const DIALOGUE_LIBRARY = {"wise": {"from": "الحكيم", "scene": "office", "items": [{"id": "wise-1", "title": "نصيحة قبل الحرب", "text": "الحرب بتكبر يا زعيم، والمنافسين بيجمعوا رجالتهم على حدود الحي. اسمعني قبل ما تتحرك.", "choices": ["أهدي وأحرك رجالتي بحساب", "أبعت رسالة تحذير بس", "أهاجم فورًا بكل قوتي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أهدي وأحرك رجالتي بحساب، وده قراري النهائي.", "reply": "حكمة الزعماء يا ابني.. القرار ده هيعيش أطول من الحرب.", "msg": "نصيحة قبل الحرب: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أبعت رسالة تحذير بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "نصيحة قبل الحرب: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أهاجم فورًا بكل قوتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "نصيحة قبل الحرب: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "wise-2", "title": "وريث العائلة", "text": "رجالتك بيسألوا في السر: مين يقود لو غبت يا زعيم؟ السؤال ده لو اتساب هيولع فتنة.", "choices": ["أعلن ترتيب القيادة بوضوح", "أخليها سر بيني وبينك", "أتجاهل السؤال"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أعلن ترتيب القيادة بوضوح، وده قراري النهائي.", "reply": "حكمة الزعماء يا ابني.. القرار ده هيعيش أطول من الحرب.", "msg": "وريث العائلة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أخليها سر بيني وبينك، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "وريث العائلة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أتجاهل السؤال، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "وريث العائلة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "wise-3", "title": "ثأر قديم", "text": "عيلة قديمة فتحت دفتر ثأر من عشرين سنة وبعتت تطلب حقها. الدم ولا الفلوس يا زعيم؟", "choices": ["أعرض دية محترمة وأقفل الدفتر", "أقابل كبيرهم وجهًا لوجه", "أرفض وأتحداهم"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أعرض دية محترمة وأقفل الدفتر، وده قراري النهائي.", "reply": "حكمة الزعماء يا ابني.. القرار ده هيعيش أطول من الحرب.", "msg": "ثأر قديم: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أقابل كبيرهم وجهًا لوجه، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ثأر قديم: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أرفض وأتحداهم، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ثأر قديم: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "wise-4", "title": "خائن في المجلس", "text": "واحد من مجلسك بيبيع أخبار الاجتماعات. عندي اسمه، بس الدليل ناقص.", "choices": ["نراقبه لحد ما يقع بالدليل", "أواجهه قدام المجلس", "أطرده فورًا من غير دليل"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نراقبه لحد ما يقع بالدليل، وده قراري النهائي.", "reply": "حكمة الزعماء يا ابني.. القرار ده هيعيش أطول من الحرب.", "msg": "خائن في المجلس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1", "flag": "traitor_watched"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أواجهه قدام المجلس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "خائن في المجلس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أطرده فورًا من غير دليل، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "خائن في المجلس: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "wise-5", "title": "هدنة الشتاء", "text": "المنافسون عارضين هدنة لحد آخر الشتاء. الهدنة راحة ولا فخ يا زعيم؟", "choices": ["أقبل بشروط مكتوبة ومراقبة", "أقبل من غير شروط", "أرفض وأكمل الحرب"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أقبل بشروط مكتوبة ومراقبة، وده قراري النهائي.", "reply": "حكمة الزعماء يا ابني.. القرار ده هيعيش أطول من الحرب.", "msg": "هدنة الشتاء: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أقبل من غير شروط، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "هدنة الشتاء: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أرفض وأكمل الحرب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "هدنة الشتاء: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "wise-6", "title": "وصية الحكيم", "text": "عمري ما بقاش طويل يا زعيم، وعاوز أسيب لك سر المدينة قبل ما أمشي. تسمعه؟", "choices": ["أسمع وأحفظ السر", "أأجل الكلام لبعدين", "مش وقت أسرار دلوقتي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أسمع وأحفظ السر، وده قراري النهائي.", "reply": "حكمة الزعماء يا ابني.. القرار ده هيعيش أطول من الحرب.", "msg": "وصية الحكيم: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أأجل الكلام لبعدين، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "وصية الحكيم: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "مش وقت أسرار دلوقتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "وصية الحكيم: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "vivian": {"from": "فيفيان كروس", "scene": "office", "items": [{"id": "vivian-1", "title": "اجتماع سري", "text": "تاجر مهم عاوز يقابلك الليلة في مكان محايد، وطالب ضمانات. أجهز إيه؟", "choices": ["حراسة خفية وضمان مكتوب", "مقابلة سرية من غير حراسة", "ألغي الاجتماع"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "حراسة خفية وضمان مكتوب، وده قراري النهائي.", "reply": "تمام يا زعيم، الاجتماع اترتب وكل حاجة تحت السيطرة.", "msg": "اجتماع سري: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "مقابلة سرية من غير حراسة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "اجتماع سري: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ألغي الاجتماع، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "اجتماع سري: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "vivian-2", "title": "ضيف خطير", "text": "ضيف من عيلة منافسة وصل القصر وبيطلب يقابلك لوحدكم. أدخله؟", "choices": ["يدخل بعد تفتيش ومراقبة", "يدخل فورًا احترامًا له", "أطرده من الباب"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "يدخل بعد تفتيش ومراقبة، وده قراري النهائي.", "reply": "تمام يا زعيم، الاجتماع اترتب وكل حاجة تحت السيطرة.", "msg": "ضيف خطير: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "يدخل فورًا احترامًا له، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ضيف خطير: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أطرده من الباب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ضيف خطير: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "vivian-3", "title": "تسريب من المكتب", "text": "ملف صفقة اتسرب من مكتبي، وثلاثة بس كانوا يعرفوه. أحقق إزاي؟", "choices": ["تحقيق هادي من غير فضيحة", "أواجه الثلاثة مع بعض", "أغير كل طاقم المكتب"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "تحقيق هادي من غير فضيحة، وده قراري النهائي.", "reply": "تمام يا زعيم، الاجتماع اترتب وكل حاجة تحت السيطرة.", "msg": "تسريب من المكتب: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أواجه الثلاثة مع بعض، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تسريب من المكتب: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أغير كل طاقم المكتب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تسريب من المكتب: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "vivian-4", "title": "صفقة اجتماعات", "text": "رجل أعمال عارض شراكة في فنادق الحي مقابل حمايتك. الصفقة مغرية ومريبة.", "choices": ["أدرسها وأفاوض على نسبة أعلى", "أقبل فورًا", "أرفض من غير ما أسمع"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أدرسها وأفاوض على نسبة أعلى، وده قراري النهائي.", "reply": "تمام يا زعيم، الاجتماع اترتب وكل حاجة تحت السيطرة.", "msg": "صفقة اجتماعات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أقبل فورًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "صفقة اجتماعات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أرفض من غير ما أسمع، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "صفقة اجتماعات: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "vivian-5", "title": "رسالة مجهولة", "text": "وصلت رسالة من غير اسم: فيه خائن قريب منك يا زعيم. أتعامل معاها إزاي؟", "choices": ["نحقق في صمت ونتحقق", "ننشر تحذير للكل", "نرميها، دي لعبة منافسين"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "نحقق في صمت ونتحقق، وده قراري النهائي.", "reply": "تمام يا زعيم، الاجتماع اترتب وكل حاجة تحت السيطرة.", "msg": "رسالة مجهولة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "ننشر تحذير للكل، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "رسالة مجهولة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نرميها، دي لعبة منافسين، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "رسالة مجهولة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "vivian-6", "title": "حفلة العائلة", "text": "حفلة العائلة السنوية قربت، والزعماء هييجوا يشوفوا قوتك. نعملها إزاي؟", "choices": ["حفلة فخمة منظمة بأمن مشدد", "حفلة بسيطة على قدنا", "نلغيها السنة دي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حفلة فخمة منظمة بأمن مشدد، وده قراري النهائي.", "reply": "تمام يا زعيم، الاجتماع اترتب وكل حاجة تحت السيطرة.", "msg": "حفلة العائلة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حفلة بسيطة على قدنا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حفلة العائلة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نلغيها السنة دي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حفلة العائلة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "roco": {"from": "روكو", "scene": "office", "items": [{"id": "roco-1", "title": "جولة دراجين", "text": "الدراجين عاوزين جولة في شوارع المدينة يوروا العضلات يا زعيم. نطلع؟", "choices": ["جولة منظمة بلا استفزاز", "جولة صاخبة في كل الأحياء", "مفيش جولات دلوقتي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "جولة منظمة بلا استفزاز، وده قراري النهائي.", "reply": "تمام يا زعيم! صوت الموتوسيكلات هيصحي المدينة كلها.", "msg": "جولة دراجين: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "جولة صاخبة في كل الأحياء، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "جولة دراجين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "مفيش جولات دلوقتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "جولة دراجين: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "roco-2", "title": "تحدي زعيم دراجين", "text": "زعيم دراجين منافس تحداني سباق على الطريق الساحلي قدام الكل. أقبل؟", "choices": ["اقبل وجهز موتوسيكلك كويس", "تفاوض على سباق ودي", "ارفض التحدي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اقبل وجهز موتوسيكلك كويس، وده قراري النهائي.", "reply": "تمام يا زعيم! صوت الموتوسيكلات هيصحي المدينة كلها.", "msg": "تحدي زعيم دراجين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تفاوض على سباق ودي، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تحدي زعيم دراجين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ارفض التحدي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تحدي زعيم دراجين: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "roco-3", "title": "حماية قافلة", "text": "قافلة بضاعة هتعدي من حي منافس الليلة وعاوزة حماية دراجين.", "choices": ["حماية كاملة بمسار بديل", "حماية خفيفة عشان ما نلفتش", "نسيب القافلة لحالها"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "حماية كاملة بمسار بديل، وده قراري النهائي.", "reply": "تمام يا زعيم! صوت الموتوسيكلات هيصحي المدينة كلها.", "msg": "حماية قافلة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حماية خفيفة عشان ما نلفتش، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حماية قافلة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نسيب القافلة لحالها، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حماية قافلة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "roco-4", "title": "دراج متمرد", "text": "دراج شاب بيتصرف من دماغه وبيعمل مشاكل باسم العائلة. أحاسبه؟", "choices": ["حساب عادل قدام الدراجين", "تحذير أخير بس", "أسيبه، حماسه مفيد"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حساب عادل قدام الدراجين، وده قراري النهائي.", "reply": "تمام يا زعيم! صوت الموتوسيكلات هيصحي المدينة كلها.", "msg": "دراج متمرد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تحذير أخير بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "دراج متمرد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أسيبه، حماسه مفيد، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "دراج متمرد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "roco-5", "title": "ورشة الموتوسيكلات", "text": "الورشة محتاجة معدات جديدة عشان موتوسيكلاتنا تبقى أسرع من الشرطة.", "choices": ["اشتري المعدات من دخل النادي", "أصلح القديم على قدنا", "أأجل الموضوع"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "اشتري المعدات من دخل النادي، وده قراري النهائي.", "reply": "تمام يا زعيم! صوت الموتوسيكلات هيصحي المدينة كلها.", "msg": "ورشة الموتوسيكلات: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أصلح القديم على قدنا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ورشة الموتوسيكلات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أأجل الموضوع، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ورشة الموتوسيكلات: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "roco-6", "title": "كمين على الطريق", "text": "سمعت إن منافسين مجهزين كمين لدراجينا على الطريق الشمالي بكرة.", "choices": ["نغير المسار ونعمل كمين مضاد", "نعدي بقوة كبيرة", "نلغي التحرك خالص"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نغير المسار ونعمل كمين مضاد، وده قراري النهائي.", "reply": "تمام يا زعيم! صوت الموتوسيكلات هيصحي المدينة كلها.", "msg": "كمين على الطريق: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نعدي بقوة كبيرة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "كمين على الطريق: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نلغي التحرك خالص، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "كمين على الطريق: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "victor": {"from": "فيكتور الذئب", "scene": "office", "items": [{"id": "victor-1", "title": "حراسة اجتماع", "text": "اجتماعك السري محتاج حراسة مرتزقة حوالين المكان كله يا زعيم.", "choices": ["حراسة كاملة بلا ظهور", "حراسة ظاهرة للهيبة", "من غير حراسة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "حراسة كاملة بلا ظهور، وده قراري النهائي.", "reply": "الأمر واضح يا زعيم. التنفيذ هيكون صامت ودقيق.", "msg": "حراسة اجتماع: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حراسة ظاهرة للهيبة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حراسة اجتماع: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "من غير حراسة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حراسة اجتماع: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "victor-2", "title": "اقتحام مخزن", "text": "مخزن المنافسين مليان بضاعة مسروقة مننا. نقتحم الليلة؟", "choices": ["اقتحام صامت بخطة خروج", "اقتحام علني برسالة قوة", "نسيب المخزن"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اقتحام صامت بخطة خروج، وده قراري النهائي.", "reply": "الأمر واضح يا زعيم. التنفيذ هيكون صامت ودقيق.", "msg": "اقتحام مخزن: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اقتحام علني برسالة قوة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "اقتحام مخزن: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نسيب المخزن، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "اقتحام مخزن: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "victor-3", "title": "عرض من عائلة تانية", "text": "عيلة منافسة عرضت عليا ضعف مرتبي عشان أسيبك يا زعيم. حبيت تعرف مني.", "choices": ["أقدر صراحتك وأزود مرتبك", "أطلب وقت أفكر", "أهدده لو فكر يمشي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أقدر صراحتك وأزود مرتبك، وده قراري النهائي.", "reply": "الأمر واضح يا زعيم. التنفيذ هيكون صامت ودقيق.", "msg": "عرض من عائلة تانية: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أطلب وقت أفكر، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عرض من عائلة تانية: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أهدده لو فكر يمشي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عرض من عائلة تانية: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "victor-4", "title": "حماية الميناء", "text": "الميناء محتاج فرقة مرتزقة ثابتة بعد سرقات الأسبوع اللي فات.", "choices": ["فرقة ثابتة بورديات", "حراسة ليلية بس", "حراس الميناء يكفوا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "فرقة ثابتة بورديات، وده قراري النهائي.", "reply": "الأمر واضح يا زعيم. التنفيذ هيكون صامت ودقيق.", "msg": "حماية الميناء: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حراسة ليلية بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حماية الميناء: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "حراس الميناء يكفوا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حماية الميناء: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "victor-5", "title": "مرتزق جريح", "text": "واحد من مرتزقتي اتصاب في عملية وبيطلب تعويض كبير لأهله.", "choices": ["تعويض محترم وعلاج كامل", "مبلغ صغير وخلاص", "أرفض، دي طبيعة الشغل"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "تعويض محترم وعلاج كامل، وده قراري النهائي.", "reply": "الأمر واضح يا زعيم. التنفيذ هيكون صامت ودقيق.", "msg": "مرتزق جريح: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "مبلغ صغير وخلاص، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مرتزق جريح: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أرفض، دي طبيعة الشغل، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مرتزق جريح: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "victor-6", "title": "عملية بلا أثر", "text": "عندي خطة عملية ما تسيبش أي أثر، بس محتاجة موافقتك وفلوس تجهيز.", "choices": ["وافق وجهز كل حاجة", "نفذ بنص التجهيز", "الغي العملية"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "وافق وجهز كل حاجة، وده قراري النهائي.", "reply": "الأمر واضح يا زعيم. التنفيذ هيكون صامت ودقيق.", "msg": "عملية بلا أثر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نفذ بنص التجهيز، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عملية بلا أثر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "الغي العملية، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عملية بلا أثر: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "sofia": {"from": "الدكتورة صوفيا", "scene": "hospital", "items": [{"id": "sofia-1", "title": "مصاب خطير", "text": "واحد من رجالتك حالته خطيرة ومحتاج عملية فورية ومعدات غالية يا زعيم.", "choices": ["اعملي العملية مهما كلفت", "استني لحد ما حالته تستقر", "انقليه مستشفى المدينة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "اعملي العملية مهما كلفت، وده قراري النهائي.", "reply": "اطمن يا زعيم، رجالتك في أيد أمينة والمستشفى جاهزة.", "msg": "مصاب خطير: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "استني لحد ما حالته تستقر، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مصاب خطير: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "انقليه مستشفى المدينة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مصاب خطير: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "sofia-2", "title": "دواء ناقص", "text": "الدواء المهم ناقص في السوق، وفيه تجار بيبيعوه بضعف تمنه.", "choices": ["اشتري بالسعر وعالجي الرجالة", "فاوضي التجار على سعر عادل", "استني لحد ما يتوفر"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اشتري بالسعر وعالجي الرجالة، وده قراري النهائي.", "reply": "اطمن يا زعيم، رجالتك في أيد أمينة والمستشفى جاهزة.", "msg": "دواء ناقص: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "فاوضي التجار على سعر عادل، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "دواء ناقص: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "استني لحد ما يتوفر، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "دواء ناقص: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "sofia-3", "title": "مستشفى ميداني", "text": "لو الحرب كبرت هنحتاج مستشفى ميداني قريب من الحي. أجهزه؟", "choices": ["جهزيه بكامل طاقته", "جهزي الأساسيات بس", "مش هنحتاجه"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "جهزيه بكامل طاقته، وده قراري النهائي.", "reply": "اطمن يا زعيم، رجالتك في أيد أمينة والمستشفى جاهزة.", "msg": "مستشفى ميداني: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "جهزي الأساسيات بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مستشفى ميداني: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "مش هنحتاجه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مستشفى ميداني: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "sofia-4", "title": "قافلة علاج", "text": "أهل الحي الفقرا محتاجين قافلة علاج، وده هيكسبك قلوبهم يا زعيم.", "choices": ["نعمل قافلة علاج كاملة", "أدوية مجانية بس", "مش وقت خير دلوقتي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نعمل قافلة علاج كاملة، وده قراري النهائي.", "reply": "اطمن يا زعيم، رجالتك في أيد أمينة والمستشفى جاهزة.", "msg": "قافلة علاج: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أدوية مجانية بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "قافلة علاج: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "مش وقت خير دلوقتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "قافلة علاج: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "sofia-5", "title": "طبيب منافس", "text": "طبيب من عيلة منافسة عاوز يشتغل عندنا وبيقول إنه هربان منهم.", "choices": ["نختبره ونراقبه فترة", "نوظفه فورًا", "نرفضه، ممكن يكون جاسوس"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "نختبره ونراقبه فترة، وده قراري النهائي.", "reply": "اطمن يا زعيم، رجالتك في أيد أمينة والمستشفى جاهزة.", "msg": "طبيب منافس: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نوظفه فورًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "طبيب منافس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نرفضه، ممكن يكون جاسوس، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "طبيب منافس: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "sofia-6", "title": "سر المريض", "text": "مصاب من المنافسين عندي في المستشفى وبيهذي بأسرارهم وهو نايم.", "choices": ["نعالجه ونسمع بهدوء", "نبلغ الشرطة عنه", "نطرده من المستشفى"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نعالجه ونسمع بهدوء، وده قراري النهائي.", "reply": "اطمن يا زعيم، رجالتك في أيد أمينة والمستشفى جاهزة.", "msg": "سر المريض: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نبلغ الشرطة عنه، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "سر المريض: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نطرده من المستشفى، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "سر المريض: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "clara": {"from": "كلارا مينديز", "scene": "hospital", "items": [{"id": "clara-1", "title": "رعاية مصابين", "text": "المصابين زادوا يا زعيم ومحتاجة ممرضات مساعدات وسراير زيادة.", "choices": ["وظفي مساعدات واشتري سراير", "اشتغلي بالموجود", "نقلل عدد المصابين المقبولين"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "وظفي مساعدات واشتري سراير، وده قراري النهائي.", "reply": "حاضر يا زعيم، هرعى رجالتك واحد واحد لحد ما يقوموا بالسلامة.", "msg": "رعاية مصابين: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اشتغلي بالموجود، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "رعاية مصابين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نقلل عدد المصابين المقبولين، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "رعاية مصابين: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "clara-2", "title": "زيارة أهل مصاب", "text": "أهل مصاب عاوزين يزوروه وهم قلقانين، والزيارة ممكن تكشف مكاننا.", "choices": ["زيارة منظمة بسرية تامة", "زيارة مفتوحة", "ممنوع الزيارات"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "زيارة منظمة بسرية تامة، وده قراري النهائي.", "reply": "حاضر يا زعيم، هرعى رجالتك واحد واحد لحد ما يقوموا بالسلامة.", "msg": "زيارة أهل مصاب: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "زيارة مفتوحة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "زيارة أهل مصاب: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ممنوع الزيارات، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "زيارة أهل مصاب: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "clara-3", "title": "دواء من السوق السودا", "text": "لقيت دواء ناقص في السوق السودا بس سعره نار يا زعيم.", "choices": ["اشتري اللي يكفي المصابين", "فاوضي على السعر", "بلاش سوق سودا"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "اشتري اللي يكفي المصابين، وده قراري النهائي.", "reply": "حاضر يا زعيم، هرعى رجالتك واحد واحد لحد ما يقوموا بالسلامة.", "msg": "دواء من السوق السودا: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "فاوضي على السعر، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "دواء من السوق السودا: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش سوق سودا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "دواء من السوق السودا: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "clara-4", "title": "ممرضة جديدة", "text": "ممرضة شاطرة قدمت تشتغل عندنا بس ماضيها مش واضح.", "choices": ["نختبرها تحت إشرافي", "نوظفها فورًا", "نرفضها"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نختبرها تحت إشرافي، وده قراري النهائي.", "reply": "حاضر يا زعيم، هرعى رجالتك واحد واحد لحد ما يقوموا بالسلامة.", "msg": "ممرضة جديدة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نوظفها فورًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ممرضة جديدة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نرفضها، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ممرضة جديدة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "clara-5", "title": "ليلة طوارئ", "text": "ليلة صعبة متوقعة بعد اشتباكات الحي، أجهز المستشفى إزاي؟", "choices": ["تجهيز طوارئ كامل", "تجهيز عادي", "نقفل المستشفى الليلة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "تجهيز طوارئ كامل، وده قراري النهائي.", "reply": "حاضر يا زعيم، هرعى رجالتك واحد واحد لحد ما يقوموا بالسلامة.", "msg": "ليلة طوارئ: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تجهيز عادي، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ليلة طوارئ: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نقفل المستشفى الليلة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ليلة طوارئ: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "clara-6", "title": "شكر أهل الحي", "text": "أهل الحي بعتوا هدية شكر للمستشفى عشان علاج ولادهم. أرد إزاي؟", "choices": ["أشكرهم باسم العائلة", "أقبل بصمت", "أرفض الهدية"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أشكرهم باسم العائلة، وده قراري النهائي.", "reply": "حاضر يا زعيم، هرعى رجالتك واحد واحد لحد ما يقوموا بالسلامة.", "msg": "شكر أهل الحي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أقبل بصمت، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شكر أهل الحي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أرفض الهدية، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شكر أهل الحي: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "cairo": {"from": "كايرو", "scene": "office", "items": [{"id": "cairo-1", "title": "توصيلة سرية", "text": "عندي توصيلة سرية الليلة والطريق مراقب من الشرطة يا زعيم.", "choices": ["خد الطريق البديل الطويل", "عدي من الطريق الرئيسي بسرعة", "أجل التوصيلة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "خد الطريق البديل الطويل، وده قراري النهائي.", "reply": "تمام يا زعيم، الطريق في دماغي والهروب مضمون.", "msg": "توصيلة سرية: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "عدي من الطريق الرئيسي بسرعة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "توصيلة سرية: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أجل التوصيلة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "توصيلة سرية: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "cairo-2", "title": "هروب من كمين", "text": "حاسس إن فيه كمين مستنيني عند الكوبري، أغير الخطة؟", "choices": ["غير المسار فورًا وبلغني", "عدي بسرعة قصوى", "ارجع بالقافلة كلها"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "غير المسار فورًا وبلغني، وده قراري النهائي.", "reply": "تمام يا زعيم، الطريق في دماغي والهروب مضمون.", "msg": "هروب من كمين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "عدي بسرعة قصوى، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "هروب من كمين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ارجع بالقافلة كلها، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "هروب من كمين: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "cairo-3", "title": "سباق شوارع", "text": "شباب الحي تحدوني سباق، والفوز هيكسبنا هيبة في الشارع.", "choices": ["شارك بعربية مجهزة وأمان", "سباق ودي صغير", "بلاش سباقات"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "شارك بعربية مجهزة وأمان، وده قراري النهائي.", "reply": "تمام يا زعيم، الطريق في دماغي والهروب مضمون.", "msg": "سباق شوارع: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "سباق ودي صغير، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "سباق شوارع: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش سباقات، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "سباق شوارع: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "cairo-4", "title": "عربية مصفحة", "text": "العربية المصفحة محتاجة صيانة غالية قبل موكبك الجاي يا زعيم.", "choices": ["صلحها بأحسن قطع غيار", "صيانة أساسية بس", "استخدم عربية عادية"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "صلحها بأحسن قطع غيار، وده قراري النهائي.", "reply": "تمام يا زعيم، الطريق في دماغي والهروب مضمون.", "msg": "عربية مصفحة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "صيانة أساسية بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عربية مصفحة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "استخدم عربية عادية، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عربية مصفحة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "cairo-5", "title": "سائق جديد", "text": "سائق شاب موهوب عاوز ينضم لينا، بس متهور شوية.", "choices": ["نختبره تحت إشرافي", "نوظفه فورًا", "نرفضه"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "نختبره تحت إشرافي، وده قراري النهائي.", "reply": "تمام يا زعيم، الطريق في دماغي والهروب مضمون.", "msg": "سائق جديد: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نوظفه فورًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "سائق جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نرفضه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "سائق جديد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "cairo-6", "title": "طريق مختصر", "text": "اكتشفت طريق مختصر ما تعرفوش الشرطة، بس بيعدي من حي منافس.", "choices": ["نجربه بحراسة خفيفة", "نستخدمه سرًا لوحدي", "بلاش مخاطرة"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نجربه بحراسة خفيفة، وده قراري النهائي.", "reply": "تمام يا زعيم، الطريق في دماغي والهروب مضمون.", "msg": "طريق مختصر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نستخدمه سرًا لوحدي، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "طريق مختصر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش مخاطرة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "طريق مختصر: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "anastasia": {"from": "أناستازيا", "scene": "office", "items": [{"id": "anastasia-1", "title": "مراقبة سطح", "text": "من فوق السطح شايفة تحركات المنافسين حوالين الحي كله يا زعيم.", "choices": ["راقبي وسجلي كل تحرك", "بلغي عن الأهداف المهمة بس", "انزلي من السطح"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "راقبي وسجلي كل تحرك، وده قراري النهائي.", "reply": "مفهوم يا زعيم. عيني على الهدف ومش هتتحرك غير بأمرك.", "msg": "مراقبة سطح: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "بلغي عن الأهداف المهمة بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مراقبة سطح: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "انزلي من السطح، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مراقبة سطح: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "anastasia-2", "title": "حماية من بعيد", "text": "اجتماعك بكرة في مكان مفتوح، أغطيك من فوق الأسطح؟", "choices": ["غطيني بفريق قناصة كامل", "غطيني لوحدك", "من غير تغطية"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "غطيني بفريق قناصة كامل، وده قراري النهائي.", "reply": "مفهوم يا زعيم. عيني على الهدف ومش هتتحرك غير بأمرك.", "msg": "حماية من بعيد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "غطيني لوحدك، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حماية من بعيد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "من غير تغطية، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حماية من بعيد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "anastasia-3", "title": "هدف متحرك", "text": "هدف مهم بيتحرك بين الأحياء وممكن يختفي الليلة. أتابعه؟", "choices": ["تابعيه وبلغيني بمكانه", "سجلي مساره بس", "سيبيه يمشي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "تابعيه وبلغيني بمكانه، وده قراري النهائي.", "reply": "مفهوم يا زعيم. عيني على الهدف ومش هتتحرك غير بأمرك.", "msg": "هدف متحرك: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "سجلي مساره بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "هدف متحرك: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبيه يمشي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "هدف متحرك: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "anastasia-4", "title": "قناص منافس", "text": "فيه قناص منافس بيتمركز على أسطح حينا من يومين.", "choices": ["حددي مكانه ونحاصره", "راقبيه من بعيد", "تجاهليه"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حددي مكانه ونحاصره، وده قراري النهائي.", "reply": "مفهوم يا زعيم. عيني على الهدف ومش هتتحرك غير بأمرك.", "msg": "قناص منافس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "راقبيه من بعيد، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "قناص منافس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "تجاهليه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "قناص منافس: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "anastasia-5", "title": "تدريب قناصة", "text": "القناصة الجداد محتاجين تدريب ميداني حقيقي عشان يبقوا جاهزين.", "choices": ["دربيهم في الميدان بأمان", "تدريب نظري بس", "أجلي التدريب"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "دربيهم في الميدان بأمان، وده قراري النهائي.", "reply": "مفهوم يا زعيم. عيني على الهدف ومش هتتحرك غير بأمرك.", "msg": "تدريب قناصة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تدريب نظري بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تدريب قناصة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أجلي التدريب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تدريب قناصة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "anastasia-6", "title": "طلقة تحذير", "text": "المنافسين بيقربوا من حدودنا، طلقة تحذير هتوقفهم عند حدهم.", "choices": ["طلقة تحذير محسوبة", "رسالة تهديد مكتوبة", "سيبيهم يقربوا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "طلقة تحذير محسوبة، وده قراري النهائي.", "reply": "مفهوم يا زعيم. عيني على الهدف ومش هتتحرك غير بأمرك.", "msg": "طلقة تحذير: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "رسالة تهديد مكتوبة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "طلقة تحذير: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبيهم يقربوا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "طلقة تحذير: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "zero": {"from": "زيرو", "scene": "office", "items": [{"id": "zero-1", "title": "اختراق كاميرات", "text": "اخترقت كاميرات الحي كله يا زعيم، أقدر أشوف تحركات الشرطة لحظة بلحظة.", "choices": ["راقب الشرطة وبلغني بالحملات", "سجل بس من غير تدخل", "اقفل الاختراق"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "راقب الشرطة وبلغني بالحملات، وده قراري النهائي.", "reply": "تمام يا زعيم. الشبكة في إيدي والأثر هيتمسح.", "msg": "اختراق كاميرات: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "سجل بس من غير تدخل، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "اختراق كاميرات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "اقفل الاختراق، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "اختراق كاميرات: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "zero-2", "title": "مسح تسجيلات", "text": "تسجيلات عملية امبارح عند الشرطة، أقدر أمسحها بس فيها مخاطرة.", "choices": ["امسحها بحذر وغطي أثرك", "شوش عليها بس", "سيبها"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "امسحها بحذر وغطي أثرك، وده قراري النهائي.", "reply": "تمام يا زعيم. الشبكة في إيدي والأثر هيتمسح.", "msg": "مسح تسجيلات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1", "flag": "records_wiped"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "شوش عليها بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مسح تسجيلات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبها، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مسح تسجيلات: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "zero-3", "title": "تتبع مخبر", "text": "مخبر الشرطة بيتحرك بين محلاتنا، تتبعته وعرفت اسمه.", "choices": ["اجمع دليل كامل عليه", "حذره من بعيد", "تجاهله"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "اجمع دليل كامل عليه، وده قراري النهائي.", "reply": "تمام يا زعيم. الشبكة في إيدي والأثر هيتمسح.", "msg": "تتبع مخبر: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حذره من بعيد، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تتبع مخبر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "تجاهله، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تتبع مخبر: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "zero-4", "title": "شبكة المنافسين", "text": "دخلت شبكة المنافسين ولقيت خططهم للشهر الجاي يا زعيم.", "choices": ["اسحب الخطط كلها بهدوء", "اسحب المهم بس", "اخرج قبل ما يحسوا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اسحب الخطط كلها بهدوء، وده قراري النهائي.", "reply": "تمام يا زعيم. الشبكة في إيدي والأثر هيتمسح.", "msg": "شبكة المنافسين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اسحب المهم بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شبكة المنافسين: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "اخرج قبل ما يحسوا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شبكة المنافسين: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "zero-5", "title": "هاكر منافس", "text": "هاكر منافس بيحاول يخترق برج اتصالاتنا من امبارح.", "choices": ["اصطاده واعرف مكانه", "صد الهجوم بس", "اقفل البرج مؤقتًا"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "اصطاده واعرف مكانه، وده قراري النهائي.", "reply": "تمام يا زعيم. الشبكة في إيدي والأثر هيتمسح.", "msg": "هاكر منافس: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "صد الهجوم بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "هاكر منافس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "اقفل البرج مؤقتًا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "هاكر منافس: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "zero-6", "title": "كنز بيانات", "text": "لقيت ملفات فساد مسؤول كبير، دي ورقة ضغط ذهبية يا زعيم.", "choices": ["احفظها لوقت الحاجة", "ابعتها للمحامي أليخاندرو", "امسحها، خطر علينا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "احفظها لوقت الحاجة، وده قراري النهائي.", "reply": "تمام يا زعيم. الشبكة في إيدي والأثر هيتمسح.", "msg": "كنز بيانات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "ابعتها للمحامي أليخاندرو، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "كنز بيانات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "امسحها، خطر علينا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "كنز بيانات: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "valeria": {"from": "فاليريا", "scene": "office", "items": [{"id": "valeria-1", "title": "ليلة كازينو", "text": "ليلة خاصة في الكازينو هتجمع أغنياء المدينة وتزود دخلنا يا زعيم.", "choices": ["ليلة فخمة بأمن مشدد", "ليلة عادية", "نلغي الليلة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "ليلة فخمة بأمن مشدد، وده قراري النهائي.", "reply": "تمام يا زعيم، الكازينو هيبقى حديث المدينة الليلة.", "msg": "ليلة كازينو: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "ليلة عادية، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ليلة كازينو: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نلغي الليلة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ليلة كازينو: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "valeria-2", "title": "زبون خاسر", "text": "زبون غني خسر كتير وبيتهم الكازينو بالغش قدام الناس.", "choices": ["هديه وعوضيه جزئيًا بذكاء", "واجهه بالأدلة", "اطرده بره"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "هديه وعوضيه جزئيًا بذكاء، وده قراري النهائي.", "reply": "تمام يا زعيم، الكازينو هيبقى حديث المدينة الليلة.", "msg": "زبون خاسر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "واجهه بالأدلة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "زبون خاسر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "اطرده بره، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "زبون خاسر: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "valeria-3", "title": "شريك جديد", "text": "رجل أعمال عاوز حصة في الكازينو بمبلغ ضخم يا زعيم.", "choices": ["فاوضي على نسبة صغيرة بشروطنا", "اقبلي فورًا", "ارفضي، الكازينو لينا"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "فاوضي على نسبة صغيرة بشروطنا، وده قراري النهائي.", "reply": "تمام يا زعيم، الكازينو هيبقى حديث المدينة الليلة.", "msg": "شريك جديد: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اقبلي فورًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شريك جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ارفضي، الكازينو لينا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شريك جديد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "valeria-4", "title": "مغنية مشهورة", "text": "مغنية مشهورة عاوزة تغني عندنا، هتجيب جمهور وصحافة.", "choices": ["احجزيها بعقد واضح", "ليلة تجريبية صغيرة", "بلاش صحافة حوالينا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "احجزيها بعقد واضح، وده قراري النهائي.", "reply": "تمام يا زعيم، الكازينو هيبقى حديث المدينة الليلة.", "msg": "مغنية مشهورة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "ليلة تجريبية صغيرة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مغنية مشهورة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش صحافة حوالينا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مغنية مشهورة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "valeria-5", "title": "غشاش محترف", "text": "غشاش محترف بيكسب كل ليلة وبيخسرنا فلوس يا زعيم.", "choices": ["امسكيه بالدليل وحاسبيه", "راقبيه بس", "سيبيه يكسب"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "امسكيه بالدليل وحاسبيه، وده قراري النهائي.", "reply": "تمام يا زعيم، الكازينو هيبقى حديث المدينة الليلة.", "msg": "غشاش محترف: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "راقبيه بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "غشاش محترف: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبيه يكسب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "غشاش محترف: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "valeria-6", "title": "بطولة بوكر", "text": "بطولة بوكر كبيرة هتخلي كازينونا الأشهر في المدينة.", "choices": ["نظم بطولة بجوائز كبيرة", "بطولة صغيرة للتجربة", "بلاش بطولات"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نظم بطولة بجوائز كبيرة، وده قراري النهائي.", "reply": "تمام يا زعيم، الكازينو هيبقى حديث المدينة الليلة.", "msg": "بطولة بوكر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "بطولة صغيرة للتجربة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "بطولة بوكر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش بطولات، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "بطولة بوكر: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "chef": {"from": "الشيف", "scene": "office", "items": [{"id": "chef-1", "title": "عشاء زعماء", "text": "عشاء الزعماء قرب يا زعيم، القائمة لازم تبهرهم وتخوفهم في نفس الوقت.", "choices": ["مائدة ملكية بأحسن ما عندك", "عشاء بسيط محترم", "نلغي العشاء"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "مائدة ملكية بأحسن ما عندك، وده قراري النهائي.", "reply": "تمام يا زعيم، المائدة هتليق باسم العائلة.", "msg": "عشاء زعماء: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "عشاء بسيط محترم، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عشاء زعماء: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نلغي العشاء، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عشاء زعماء: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "chef-2", "title": "مكونات نادرة", "text": "لقيت مكونات نادرة هتخلي أكلنا حديث المدينة، بس غالية.", "choices": ["اشتريها واعمل وليمة", "اشتري كمية صغيرة", "بلاش تبذير"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اشتريها واعمل وليمة، وده قراري النهائي.", "reply": "تمام يا زعيم، المائدة هتليق باسم العائلة.", "msg": "مكونات نادرة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اشتري كمية صغيرة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مكونات نادرة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش تبذير، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مكونات نادرة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "chef-3", "title": "شيف مساعد", "text": "شيف شاب موهوب عاوز يتعلم عندي ويشتغل في صالة الطعام.", "choices": ["علمه تحت إشرافي", "جربه أسبوع", "ارفضه"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "علمه تحت إشرافي، وده قراري النهائي.", "reply": "تمام يا زعيم، المائدة هتليق باسم العائلة.", "msg": "شيف مساعد: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "جربه أسبوع، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شيف مساعد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ارفضه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شيف مساعد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "chef-4", "title": "ضيف حساس", "text": "ضيف مهم عنده حساسية من أكل معين وغلطة واحدة هتبقى كارثة.", "choices": ["قائمة خاصة آمنة له", "نفس قائمة الكل بحذر", "نعتذر عن استضافته"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "قائمة خاصة آمنة له، وده قراري النهائي.", "reply": "تمام يا زعيم، المائدة هتليق باسم العائلة.", "msg": "ضيف حساس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نفس قائمة الكل بحذر، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ضيف حساس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نعتذر عن استضافته، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ضيف حساس: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "chef-5", "title": "مأدبة الحي", "text": "أهل الحي عاوزين مأدبة شعبية باسم العائلة في الساحة.", "choices": ["مأدبة كبيرة للكل", "أكل مجاني للمحتاجين بس", "بلاش مآدب"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "مأدبة كبيرة للكل، وده قراري النهائي.", "reply": "تمام يا زعيم، المائدة هتليق باسم العائلة.", "msg": "مأدبة الحي: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أكل مجاني للمحتاجين بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مأدبة الحي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش مآدب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مأدبة الحي: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "chef-6", "title": "سر الوصفة", "text": "وصفتي السرية اتسربت لمطعم منافس يا زعيم.", "choices": ["غير الوصفة واعمل أحسن منها", "حقق مين سربها", "سيبها، الأصل عندنا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "غير الوصفة واعمل أحسن منها، وده قراري النهائي.", "reply": "تمام يا زعيم، المائدة هتليق باسم العائلة.", "msg": "سر الوصفة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حقق مين سربها، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "سر الوصفة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبها، الأصل عندنا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "سر الوصفة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "marco": {"from": "ماركو", "scene": "office", "items": [{"id": "marco-1", "title": "غسيل فلوس", "text": "عندي طريقة نظيفة تدخل فلوس العمليات في حسابات شرعية يا زعيم.", "choices": ["نفذها بحذر كامل", "جزء صغير للتجربة", "بلاش مخاطرة دلوقتي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "نفذها بحذر كامل، وده قراري النهائي.", "reply": "تمام يا زعيم، الحسابات مضبوطة وفلوس العائلة في أمان.", "msg": "غسيل فلوس: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "جزء صغير للتجربة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "غسيل فلوس: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش مخاطرة دلوقتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "غسيل فلوس: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "marco-2", "title": "قرض صاحب محل", "text": "صاحب محل كبير طلب قرض من البنك مقابل ولائه للعائلة.", "choices": ["قرض بشروط واضحة وضمانات", "قرض صغير للتجربة", "ارفض القرض"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "قرض بشروط واضحة وضمانات، وده قراري النهائي.", "reply": "تمام يا زعيم، الحسابات مضبوطة وفلوس العائلة في أمان.", "msg": "قرض صاحب محل: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "قرض صغير للتجربة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "قرض صاحب محل: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ارفض القرض، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "قرض صاحب محل: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "marco-3", "title": "مراجعة حسابات", "text": "مراجعة الحسابات بينت فرق صغير مش مفهوم في دفاتر الكازينو.", "choices": ["حقق لحد ما تعرف السبب", "راقب الشهر الجاي", "تجاهل الفرق"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "حقق لحد ما تعرف السبب، وده قراري النهائي.", "reply": "تمام يا زعيم، الحسابات مضبوطة وفلوس العائلة في أمان.", "msg": "مراجعة حسابات: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "راقب الشهر الجاي، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مراجعة حسابات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "تجاهل الفرق، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مراجعة حسابات: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "marco-4", "title": "استثمار عقاري", "text": "عمارة في قلب الحي معروضة بسعر لقطة وهتزود نفوذنا.", "choices": ["اشتريها باسم شركة نظيفة", "فاوض على سعر أقل", "بلاش عقارات دلوقتي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اشتريها باسم شركة نظيفة، وده قراري النهائي.", "reply": "تمام يا زعيم، الحسابات مضبوطة وفلوس العائلة في أمان.", "msg": "استثمار عقاري: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "فاوض على سعر أقل، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "استثمار عقاري: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش عقارات دلوقتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "استثمار عقاري: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "marco-5", "title": "مدقق خارجي", "text": "مدقق من البنك المركزي جاي يراجع حساباتنا الأسبوع الجاي.", "choices": ["جهز دفاتر نظيفة تمامًا", "أجل المراجعة", "استقبله من غير تجهيز"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "جهز دفاتر نظيفة تمامًا، وده قراري النهائي.", "reply": "تمام يا زعيم، الحسابات مضبوطة وفلوس العائلة في أمان.", "msg": "مدقق خارجي: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أجل المراجعة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "مدقق خارجي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "استقبله من غير تجهيز، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "مدقق خارجي: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "marco-6", "title": "خزنة جديدة", "text": "الخزنة القديمة بقت ضعيفة قدام اللصوص المحترفين يا زعيم.", "choices": ["اشتري خزنة حديثة", "زود الحراسة بس", "الخزنة تكفي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اشتري خزنة حديثة، وده قراري النهائي.", "reply": "تمام يا زعيم، الحسابات مضبوطة وفلوس العائلة في أمان.", "msg": "خزنة جديدة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "زود الحراسة بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "خزنة جديدة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "الخزنة تكفي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "خزنة جديدة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "fini": {"from": "فيني", "scene": "market", "items": [{"id": "fini-1", "title": "شحنة ليلية", "text": "شحنة مهمة واصلة الميناء الليلة والجمارك مركزة يا زعيم.", "choices": ["استلمها بمسار آمن وحراسة", "استلمها عادي", "أجل الاستلام"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "استلمها بمسار آمن وحراسة، وده قراري النهائي.", "reply": "تمام يا زعيم، الميناء والبوابة تحت عيني دايمًا.", "msg": "شحنة ليلية: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "استلمها عادي، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شحنة ليلية: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أجل الاستلام، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شحنة ليلية: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "fini-2", "title": "جمارك مشبوهة", "text": "موظف جمارك جديد بيفتش كل حاجة وبيسأل أسئلة كتير.", "choices": ["اتعامل معاه قانونيًا بهدوء", "كلم المحامي أليخاندرو", "هدده من بعيد"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اتعامل معاه قانونيًا بهدوء، وده قراري النهائي.", "reply": "تمام يا زعيم، الميناء والبوابة تحت عيني دايمًا.", "msg": "جمارك مشبوهة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "كلم المحامي أليخاندرو، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "جمارك مشبوهة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "هدده من بعيد، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "جمارك مشبوهة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "fini-3", "title": "إتاوة متأخرة", "text": "محل كبير على الرصيف مأخر الإتاوة وبيختبرنا يا زعيم.", "choices": ["كلمه بحزم وهدوء", "روح له ببرونو", "سيبه لبعدين"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "كلمه بحزم وهدوء، وده قراري النهائي.", "reply": "تمام يا زعيم، الميناء والبوابة تحت عيني دايمًا.", "msg": "إتاوة متأخرة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "روح له ببرونو، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "إتاوة متأخرة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبه لبعدين، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "إتاوة متأخرة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "fini-4", "title": "عامل ميناء خائن", "text": "عامل ميناء بيبلغ المنافسين بمواعيد شحناتنا.", "choices": ["اجمع دليل وواجهه", "راقبه بس", "اطرده فورًا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اجمع دليل وواجهه، وده قراري النهائي.", "reply": "تمام يا زعيم، الميناء والبوابة تحت عيني دايمًا.", "msg": "عامل ميناء خائن: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "راقبه بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عامل ميناء خائن: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "اطرده فورًا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عامل ميناء خائن: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "fini-5", "title": "رصيف جديد", "text": "رصيف فاضي في الميناء ممكن يبقى بتاعنا ويزود دخلنا.", "choices": ["استأجره بشروط كويسة", "فاوض على السعر", "مش محتاجينه"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "استأجره بشروط كويسة، وده قراري النهائي.", "reply": "تمام يا زعيم، الميناء والبوابة تحت عيني دايمًا.", "msg": "رصيف جديد: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "فاوض على السعر، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "رصيف جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "مش محتاجينه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "رصيف جديد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "fini-6", "title": "عاصفة بحرية", "text": "عاصفة جاية على الميناء والشحنات في خطر يا زعيم.", "choices": ["أمن الشحنات والمخازن", "انقل المهم بس", "سيبها على ربنا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أمن الشحنات والمخازن، وده قراري النهائي.", "reply": "تمام يا زعيم، الميناء والبوابة تحت عيني دايمًا.", "msg": "عاصفة بحرية: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "انقل المهم بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عاصفة بحرية: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبها على ربنا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عاصفة بحرية: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "bruno": {"from": "برونو كوستا", "scene": "office", "items": [{"id": "bruno-1", "title": "حراسة بوابة", "text": "عربيات غريبة بتلف حوالين السور من امبارح يا زعيم.", "choices": ["زود الحراسة وسجل النمر", "راقب بس", "تجاهلها"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "زود الحراسة وسجل النمر، وده قراري النهائي.", "reply": "تمام يا زعيم، البوابة مقفولة ومحدش هيعدي من غير إذنك.", "msg": "حراسة بوابة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "راقب بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حراسة بوابة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "تجاهلها، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حراسة بوابة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "bruno-2", "title": "زائر مجهول", "text": "راجل مجهول عند البوابة بيطلب يقابل الزعيم ويرفض يقول اسمه.", "choices": ["فتشه وخليه يستنى بره", "دخله فورًا", "اطرده"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "فتشه وخليه يستنى بره، وده قراري النهائي.", "reply": "تمام يا زعيم، البوابة مقفولة ومحدش هيعدي من غير إذنك.", "msg": "زائر مجهول: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "دخله فورًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "زائر مجهول: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "اطرده، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "زائر مجهول: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "bruno-3", "title": "حارس نايم", "text": "حارس نام في ورديته الليلية والبوابة فضلت مكشوفة ساعة.", "choices": ["حساب عادل وتحذير أخير", "خصم من مرتبه", "طرد فوري"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "حساب عادل وتحذير أخير، وده قراري النهائي.", "reply": "تمام يا زعيم، البوابة مقفولة ومحدش هيعدي من غير إذنك.", "msg": "حارس نايم: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "خصم من مرتبه، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حارس نايم: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "طرد فوري، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حارس نايم: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "bruno-4", "title": "سور محتاج تصليح", "text": "جزء من السور ضعف وممكن يتسلق منه أي حد يا زعيم.", "choices": ["صلحه وقويه فورًا", "حط حراسة عنده", "أجل التصليح"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "صلحه وقويه فورًا، وده قراري النهائي.", "reply": "تمام يا زعيم، البوابة مقفولة ومحدش هيعدي من غير إذنك.", "msg": "سور محتاج تصليح: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حط حراسة عنده، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "سور محتاج تصليح: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أجل التصليح، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "سور محتاج تصليح: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "bruno-5", "title": "كلاب حراسة", "text": "كلاب حراسة مدربة هتزود أمان القصر والسور.", "choices": ["هات كلاب مدربة", "كلب واحد للتجربة", "بلاش كلاب"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "هات كلاب مدربة، وده قراري النهائي.", "reply": "تمام يا زعيم، البوابة مقفولة ومحدش هيعدي من غير إذنك.", "msg": "كلاب حراسة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "كلب واحد للتجربة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "كلاب حراسة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش كلاب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "كلاب حراسة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "bruno-6", "title": "رسالة عند البوابة", "text": "لقيت رسالة تهديد متعلقة على البوابة الفجر يا زعيم.", "choices": ["حقق في الكاميرات وبلغ زيرو", "زود الحراسة بس", "ارميها"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حقق في الكاميرات وبلغ زيرو، وده قراري النهائي.", "reply": "تمام يا زعيم، البوابة مقفولة ومحدش هيعدي من غير إذنك.", "msg": "رسالة عند البوابة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "زود الحراسة بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "رسالة عند البوابة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ارميها، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "رسالة عند البوابة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "diego": {"from": "الضابط دييجو", "scene": "police", "items": [{"id": "diego-1", "title": "حملة شرطة", "text": "قيادة الشرطة مجهزة حملة على حيك الليلة يا زعيم، وحرارة الشرطة عليت.", "choices": ["نهدي اللعب ونخفي الأثر", "نكلم المحامي يوقفها قانونيًا", "نواجه الحملة علنًا"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "نهدي اللعب ونخفي الأثر، وده قراري النهائي.", "reply": "تمام يا زعيم.. بس خليك فاكر إن الحرارة لو عليت مش هقدر أحميك.", "msg": "حملة شرطة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نكلم المحامي يوقفها قانونيًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حملة شرطة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نواجه الحملة علنًا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حملة شرطة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "diego-2", "title": "تحذير قبل مداهمة", "text": "مداهمة على مخزن من مخازنك بكرة الفجر، ده تحذيري الأخير.", "choices": ["فضي المخزن الليلة", "انقل المهم بس", "سيبه، مفيش حاجة تديننا"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "فضي المخزن الليلة، وده قراري النهائي.", "reply": "تمام يا زعيم.. بس خليك فاكر إن الحرارة لو عليت مش هقدر أحميك.", "msg": "تحذير قبل مداهمة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "انقل المهم بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تحذير قبل مداهمة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "سيبه، مفيش حاجة تديننا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تحذير قبل مداهمة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "diego-3", "title": "صفقة معلومات", "text": "عندي معلومات عن مخبر بيشتغل ضدك، قصادها خدمة صغيرة.", "choices": ["نتفق على تبادل عادل", "اسمع المعلومات الأول", "بلاش صفقات مع الشرطة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "نتفق على تبادل عادل، وده قراري النهائي.", "reply": "تمام يا زعيم.. بس خليك فاكر إن الحرارة لو عليت مش هقدر أحميك.", "msg": "صفقة معلومات: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اسمع المعلومات الأول، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "صفقة معلومات: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش صفقات مع الشرطة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "صفقة معلومات: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "diego-4", "title": "ضابط جديد", "text": "ضابط جديد متحمس وصل القسم وعاوز يثبت نفسه على حسابك.", "choices": ["نتعامل قانونيًا ونهدي", "نراقب تحركاته", "نستفزه"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نتعامل قانونيًا ونهدي، وده قراري النهائي.", "reply": "تمام يا زعيم.. بس خليك فاكر إن الحرارة لو عليت مش هقدر أحميك.", "msg": "ضابط جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نراقب تحركاته، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ضابط جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نستفزه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ضابط جديد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "diego-5", "title": "ملف قديم", "text": "ملف قضية قديمة ضد رجالتك ظهر تاني في القسم يا زعيم.", "choices": ["ابعت المحامي يقفله", "نتفاوض على غرامة", "نتجاهله"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "ابعت المحامي يقفله، وده قراري النهائي.", "reply": "تمام يا زعيم.. بس خليك فاكر إن الحرارة لو عليت مش هقدر أحميك.", "msg": "ملف قديم: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نتفاوض على غرامة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ملف قديم: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نتجاهله، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ملف قديم: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "diego-6", "title": "هدنة شرطة", "text": "القيادة عاوزة هدوء في المدينة وعارضة هدنة غير رسمية.", "choices": ["هدنة بشروط واضحة", "هدوء من غير اتفاق", "نرفض الهدنة"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "هدنة بشروط واضحة، وده قراري النهائي.", "reply": "تمام يا زعيم.. بس خليك فاكر إن الحرارة لو عليت مش هقدر أحميك.", "msg": "هدنة شرطة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "هدوء من غير اتفاق، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "هدنة شرطة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نرفض الهدنة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "هدنة شرطة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "volkov": {"from": "القاضي فولكوف", "scene": "court", "items": [{"id": "volkov-1", "title": "جلسة محكمة", "text": "جلسة محاكمة واحد من رجالتك بكرة، والأدلة مش في صالحه.", "choices": ["محامي قوي ودفاع كامل", "تفاوض على حكم مخفف", "شاهد يختفي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "محامي قوي ودفاع كامل، وده قراري النهائي.", "reply": "المحكمة لا تعرف المجاملة يا زعيم.. لكنها تعرف القانون.", "msg": "جلسة محكمة: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تفاوض على حكم مخفف، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "جلسة محكمة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "شاهد يختفي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "جلسة محكمة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "volkov-2", "title": "حكم مخفف", "text": "النيابة عارضة حكم مخفف مقابل اعتراف جزئي من رجلك.", "choices": ["نقبل بعد رأي المحامي", "نرفض ونكمل المحاكمة", "نضغط على النيابة"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نقبل بعد رأي المحامي، وده قراري النهائي.", "reply": "المحكمة لا تعرف المجاملة يا زعيم.. لكنها تعرف القانون.", "msg": "حكم مخفف: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نرفض ونكمل المحاكمة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حكم مخفف: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نضغط على النيابة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حكم مخفف: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "volkov-3", "title": "ابتزاز قاضٍ", "text": "وصلني عرض رشوة باسمك يا زعيم، وأنا لا أقبل.. ولا أنسى.", "choices": ["أنا ما بعتش حاجة، حقق في الموضوع", "اعتذر رسميًا", "تجاهل الموضوع"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أنا ما بعتش حاجة، حقق في الموضوع، وده قراري النهائي.", "reply": "المحكمة لا تعرف المجاملة يا زعيم.. لكنها تعرف القانون.", "msg": "ابتزاز قاضٍ: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اعتذر رسميًا، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ابتزاز قاضٍ: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "تجاهل الموضوع، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ابتزاز قاضٍ: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "volkov-4", "title": "قضية أرض", "text": "نزاع أرض بين العائلة وتاجر كبير وصل محكمتي.", "choices": ["نلعبها قانوني بالأوراق", "نتفاوض بره المحكمة", "نضغط على التاجر"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نلعبها قانوني بالأوراق، وده قراري النهائي.", "reply": "المحكمة لا تعرف المجاملة يا زعيم.. لكنها تعرف القانون.", "msg": "قضية أرض: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نتفاوض بره المحكمة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "قضية أرض: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نضغط على التاجر، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "قضية أرض: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "volkov-5", "title": "شاهد رئيسي", "text": "شاهد رئيسي ضد رجالتك طلب حماية الشرطة.", "choices": ["المحامي يطعن في شهادته", "نتفاوض مع الشاهد", "نخوفه"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "المحامي يطعن في شهادته، وده قراري النهائي.", "reply": "المحكمة لا تعرف المجاملة يا زعيم.. لكنها تعرف القانون.", "msg": "شاهد رئيسي: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نتفاوض مع الشاهد، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شاهد رئيسي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نخوفه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شاهد رئيسي: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "volkov-6", "title": "سمعة المحكمة", "text": "الصحافة بتتكلم عن علاقتك بالمحكمة يا زعيم، وده خطر علينا.", "choices": ["نبعد تمامًا ونلعب قانوني", "بيان رسمي ينفي", "نتجاهل الصحافة"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نبعد تمامًا ونلعب قانوني، وده قراري النهائي.", "reply": "المحكمة لا تعرف المجاملة يا زعيم.. لكنها تعرف القانون.", "msg": "سمعة المحكمة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "بيان رسمي ينفي، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "سمعة المحكمة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نتجاهل الصحافة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "سمعة المحكمة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "lawyer": {"from": "المحامي أليخاندرو", "scene": "court", "items": [{"id": "lawyer-1", "title": "قضية رجالة", "text": "قضية رجالتك قدام القاضي فولكوف، وعندي خطة دفاع قوية.", "choices": ["نفذ خطة الدفاع كاملة", "تفاوض على حكم مخفف", "أجل الجلسة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "نفذ خطة الدفاع كاملة، وده قراري النهائي.", "reply": "تمام يا زعيم، القضية في إيدي والقانون هيشتغل لصالحنا.", "msg": "قضية رجالة: هيبة +3، حرارة -3، دخل +800، ولاء +3", "flag": "legal_shield"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تفاوض على حكم مخفف، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "قضية رجالة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أجل الجلسة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "قضية رجالة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "lawyer-2", "title": "شاهد يختفي", "text": "شاهد الإثبات ممكن يختفي قبل الجلسة لو اتكلمنا معاه صح.", "choices": ["كلام قانوني يقنعه يتراجع", "عرض تعويض للشاهد", "خوفه يختفي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "كلام قانوني يقنعه يتراجع، وده قراري النهائي.", "reply": "تمام يا زعيم، القضية في إيدي والقانون هيشتغل لصالحنا.", "msg": "شاهد يختفي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "عرض تعويض للشاهد، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شاهد يختفي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "خوفه يختفي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شاهد يختفي: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "lawyer-3", "title": "دليل جديد", "text": "لقيت دليل يبرئ رجالتك بس مصدره مش نظيف قانونيًا.", "choices": ["قدمه بطريقة قانونية ذكية", "استخدمه في التفاوض بس", "امسحه"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "قدمه بطريقة قانونية ذكية، وده قراري النهائي.", "reply": "تمام يا زعيم، القضية في إيدي والقانون هيشتغل لصالحنا.", "msg": "دليل جديد: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "استخدمه في التفاوض بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "دليل جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "امسحه، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "دليل جديد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "lawyer-4", "title": "عقد شراكة", "text": "عقد شراكة الكازينو فيه بنود ملغومة ضدك يا زعيم.", "choices": ["أعد صياغة العقد بشروطنا", "وقع بعد تعديلات صغيرة", "ارفض الشراكة"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أعد صياغة العقد بشروطنا، وده قراري النهائي.", "reply": "تمام يا زعيم، القضية في إيدي والقانون هيشتغل لصالحنا.", "msg": "عقد شراكة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "وقع بعد تعديلات صغيرة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عقد شراكة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ارفض الشراكة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عقد شراكة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "lawyer-5", "title": "تحقيق مالي", "text": "النيابة بتحقق في حسابات البنك وطلبت مستندات.", "choices": ["جهز مستندات نظيفة مع ماركو", "اطلب تأجيل رسمي", "تجاهل الطلب"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "جهز مستندات نظيفة مع ماركو، وده قراري النهائي.", "reply": "تمام يا زعيم، القضية في إيدي والقانون هيشتغل لصالحنا.", "msg": "تحقيق مالي: هيبة +3، حرارة -3، دخل +800، ولاء +3", "flag": "legal_shield"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اطلب تأجيل رسمي، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تحقيق مالي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "تجاهل الطلب، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تحقيق مالي: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "lawyer-6", "title": "قضية أرض السوق", "text": "أصحاب محلات السوق رفعوا قضية ضد الإتاوات يا زعيم.", "choices": ["دفاع قانوني وتسوية عادلة", "تسوية سريعة بفلوس", "نضغط عليهم يسحبوا القضية"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "دفاع قانوني وتسوية عادلة، وده قراري النهائي.", "reply": "تمام يا زعيم، القضية في إيدي والقانون هيشتغل لصالحنا.", "msg": "قضية أرض السوق: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تسوية سريعة بفلوس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "قضية أرض السوق: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نضغط عليهم يسحبوا القضية، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "قضية أرض السوق: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "giuseppe": {"from": "جوزيبي صاحب المحل", "scene": "market", "items": [{"id": "giuseppe-1", "title": "إتاوة الشهر", "text": "السوق نايم الشهر ده يا زعيم، الإتاوة تقيلة على المحلات الصغيرة.", "choices": ["أخفف الشهر ده وأزود الحماية", "أثبت الإتاوة وأطمنكم", "أزود الإتاوة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أخفف الشهر ده وأزود الحماية، وده قراري النهائي.", "reply": "ربنا يخليك يا زعيم، السوق كله في حمايتك.", "msg": "إتاوة الشهر: هيبة +3، حرارة -3، دخل +800، ولاء +3", "flag": "market_loyal"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أثبت الإتاوة وأطمنكم، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "إتاوة الشهر: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أزود الإتاوة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "إتاوة الشهر: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "giuseppe-2", "title": "حماية من عصابة", "text": "عصابة صغيرة بتهدد محلاتنا وبتطلب إتاوة تانية يا زعيم.", "choices": ["حماية كاملة من رجالتي", "نتفاوض مع العصابة", "ادفعوا لهم كمان"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حماية كاملة من رجالتي، وده قراري النهائي.", "reply": "ربنا يخليك يا زعيم، السوق كله في حمايتك.", "msg": "حماية من عصابة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نتفاوض مع العصابة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حماية من عصابة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ادفعوا لهم كمان، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حماية من عصابة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "giuseppe-3", "title": "تأجيل دفع", "text": "محلي اتحرق جزء منه ومش قادر أدفع الشهر ده يا زعيم.", "choices": ["أأجل الدفع وأساعد في التصليح", "ادفع النص بس", "ادفع كامل في معادك"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أأجل الدفع وأساعد في التصليح، وده قراري النهائي.", "reply": "ربنا يخليك يا زعيم، السوق كله في حمايتك.", "msg": "تأجيل دفع: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "ادفع النص بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تأجيل دفع: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "ادفع كامل في معادك، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تأجيل دفع: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "giuseppe-4", "title": "محل جديد", "text": "عاوز أفتح محل تاني في الحي وعاوز مباركتك وحمايتك.", "choices": ["افتح وأنا في ضهرك", "افتح بشروط السوق", "بلاش توسع دلوقتي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "افتح وأنا في ضهرك، وده قراري النهائي.", "reply": "ربنا يخليك يا زعيم، السوق كله في حمايتك.", "msg": "محل جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "افتح بشروط السوق، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "محل جديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش توسع دلوقتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "محل جديد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "giuseppe-5", "title": "شكوى السوق", "text": "أصحاب المحلات اشتكوا من سرقات ليلية في السوق.", "choices": ["حراسة ليلية للسوق", "كاميرات مراقبة", "بلغوا الشرطة"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "حراسة ليلية للسوق، وده قراري النهائي.", "reply": "ربنا يخليك يا زعيم، السوق كله في حمايتك.", "msg": "شكوى السوق: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "كاميرات مراقبة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شكوى السوق: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلغوا الشرطة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شكوى السوق: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "giuseppe-6", "title": "وليمة السوق", "text": "أهل السوق عاوزين يعملوا وليمة شكر لحمايتك يا زعيم.", "choices": ["أحضر وأشاركهم", "أبعت هدية باسم العائلة", "أعتذر عن الحضور"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أحضر وأشاركهم، وده قراري النهائي.", "reply": "ربنا يخليك يا زعيم، السوق كله في حمايتك.", "msg": "وليمة السوق: هيبة +2، حرارة +2، دخل +1,200، ولاء +1", "flag": "market_loyal"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أبعت هدية باسم العائلة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "وليمة السوق: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "أعتذر عن الحضور، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "وليمة السوق: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "silvano": {"from": "دون سيلفانو", "scene": "office", "items": [{"id": "silvano-1", "title": "تفاوض أحياء", "text": "أحياؤك بتكبر يا زعيم، وحدودنا بتتقاطع. نقسم المدينة بالعقل؟", "choices": ["تقسيم عادل مكتوب", "تفاوض على حي واحد", "لا تقسيم، المدينة ليا"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "تقسيم عادل مكتوب، وده قراري النهائي.", "reply": "احترام متبادل يا زعيم.. المدينة تكفي الكل لو عرفنا نقسمها.", "msg": "تفاوض أحياء: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تفاوض على حي واحد، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "تفاوض أحياء: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "لا تقسيم، المدينة ليا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "تفاوض أحياء: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "silvano-2", "title": "رسالة تهديد", "text": "رجالتك قربوا من منطقتي زيادة، ودي رسالة تحذير أخيرة.", "choices": ["نحترم الحدود المتفق عليها", "اجتماع لتوضيح الحدود", "نتحدى التحذير"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نحترم الحدود المتفق عليها، وده قراري النهائي.", "reply": "احترام متبادل يا زعيم.. المدينة تكفي الكل لو عرفنا نقسمها.", "msg": "رسالة تهديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "اجتماع لتوضيح الحدود، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "رسالة تهديد: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نتحدى التحذير، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "رسالة تهديد: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "silvano-3", "title": "شراكة ميناء", "text": "الميناء يكفي عيلتين لو اتشاركنا الأرصفة يا زعيم.", "choices": ["شراكة بشروط واضحة", "تجربة شهر واحد", "الميناء بتاعي لوحدي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "شراكة بشروط واضحة، وده قراري النهائي.", "reply": "احترام متبادل يا زعيم.. المدينة تكفي الكل لو عرفنا نقسمها.", "msg": "شراكة ميناء: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تجربة شهر واحد، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شراكة ميناء: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "الميناء بتاعي لوحدي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شراكة ميناء: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "silvano-4", "title": "ثأر رجالة", "text": "رجالتي ورجالتك اشتبكوا في السوق وسقط جرحى من الطرفين.", "choices": ["هدنة وتعويض للجرحى", "تحقيق مشترك", "نرد الاشتباك أكبر"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "هدنة وتعويض للجرحى، وده قراري النهائي.", "reply": "احترام متبادل يا زعيم.. المدينة تكفي الكل لو عرفنا نقسمها.", "msg": "ثأر رجالة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تحقيق مشترك، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "ثأر رجالة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "نرد الاشتباك أكبر، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "ثأر رجالة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "silvano-5", "title": "عرض سلام", "text": "تعبت من الحرب يا زعيم، عارض سلام طويل بين عيلتينا.", "choices": ["سلام بشروط وضمانات", "هدنة مؤقتة", "لا سلام مع المنافسين"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "سلام بشروط وضمانات، وده قراري النهائي.", "reply": "احترام متبادل يا زعيم.. المدينة تكفي الكل لو عرفنا نقسمها.", "msg": "عرض سلام: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "هدنة مؤقتة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عرض سلام: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "لا سلام مع المنافسين، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عرض سلام: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "silvano-6", "title": "خائن مشترك", "text": "فيه خائن بيبيع أخبار عيلتينا للشرطة، لازم نوقفه سوا.", "choices": ["نتعاون لاصطياده", "كل عيلة تحقق لوحدها", "مش مشكلتي"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نتعاون لاصطياده، وده قراري النهائي.", "reply": "احترام متبادل يا زعيم.. المدينة تكفي الكل لو عرفنا نقسمها.", "msg": "خائن مشترك: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "كل عيلة تحقق لوحدها، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "خائن مشترك: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "مش مشكلتي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "خائن مشترك: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}, "renata": {"from": "المدام ريناتا", "scene": "office", "items": [{"id": "renata-1", "title": "شراكة كازينو", "text": "كازينوك بيكبر يا زعيم، شراكة بينا هتخليه الأول في المدينة.", "choices": ["شراكة بنسبة صغيرة بشروطي", "تفاوض على التفاصيل", "الكازينو ليا لوحدي"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "شراكة بنسبة صغيرة بشروطي، وده قراري النهائي.", "reply": "ذوقك رفيع يا زعيم.. والشراكة معايا دايمًا مربحة.", "msg": "شراكة كازينو: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تفاوض على التفاصيل، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "شراكة كازينو: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "الكازينو ليا لوحدي، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "شراكة كازينو: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "renata-2", "title": "حرب باردة", "text": "رجالتك بيضايقوا زباين كازينوهاتي، وده مش لعب نظيف.", "choices": ["نوقف المضايقات ونحترم الحدود", "تحقيق في الموضوع", "دي منافسة عادية"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "نوقف المضايقات ونحترم الحدود، وده قراري النهائي.", "reply": "ذوقك رفيع يا زعيم.. والشراكة معايا دايمًا مربحة.", "msg": "حرب باردة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تحقيق في الموضوع، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حرب باردة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "دي منافسة عادية، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حرب باردة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "renata-3", "title": "معلومة ذهبية", "text": "عندي معلومة عن حملة شرطة جاية عليك، تمنها معروف يا زعيم.", "choices": ["أشتري المعلومة بسعر عادل", "أسمعها الأول", "مش محتاج معلوماتك"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "أشتري المعلومة بسعر عادل، وده قراري النهائي.", "reply": "ذوقك رفيع يا زعيم.. والشراكة معايا دايمًا مربحة.", "msg": "معلومة ذهبية: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "أسمعها الأول، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "معلومة ذهبية: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "مش محتاج معلوماتك، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "معلومة ذهبية: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "renata-4", "title": "حفلة مشتركة", "text": "حفلة مشتركة بين عيلتينا هتورّي المدينة إننا أقوياء ومتحدين.", "choices": ["حفلة فخمة بأمن مشترك", "حفلة صغيرة للتجربة", "بلاش حفلات مشتركة"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حفلة فخمة بأمن مشترك، وده قراري النهائي.", "reply": "ذوقك رفيع يا زعيم.. والشراكة معايا دايمًا مربحة.", "msg": "حفلة مشتركة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "حفلة صغيرة للتجربة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "حفلة مشتركة: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "بلاش حفلات مشتركة، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "حفلة مشتركة: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "renata-5", "title": "منطقة متنازع", "text": "الحي اللي بينا بقى متنازع عليه، نحسمه إزاي يا زعيم؟", "choices": ["تقسيم عادل للحي", "إدارة مشتركة", "الحي كله ليا"], "effects": [{"prestige": 3, "heat": -3, "money": 800, "loyalty": 3, "boss": "تقسيم عادل للحي، وده قراري النهائي.", "reply": "ذوقك رفيع يا زعيم.. والشراكة معايا دايمًا مربحة.", "msg": "منطقة متنازع: هيبة +3، حرارة -3، دخل +800، ولاء +3"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "إدارة مشتركة، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "منطقة متنازع: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "الحي كله ليا، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "منطقة متنازع: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}, {"id": "renata-6", "title": "عرض زواج سياسي", "text": "تحالف عيلتينا ممكن يبقى أقوى من أي حرب يا زعيم.", "choices": ["تحالف مكتوب بضمانات", "صداقة وتجارة بس", "لا تحالفات"], "effects": [{"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "تحالف مكتوب بضمانات، وده قراري النهائي.", "reply": "ذوقك رفيع يا زعيم.. والشراكة معايا دايمًا مربحة.", "msg": "عرض زواج سياسي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": 2, "heat": 2, "money": 1200, "loyalty": 1, "boss": "صداقة وتجارة بس، وده قراري النهائي.", "reply": "تمام يا زعيم، هنفذ ونشوف النتيجة.", "msg": "عرض زواج سياسي: هيبة +2، حرارة +2، دخل +1,200، ولاء +1"}, {"prestige": -2, "heat": 5, "money": -600, "loyalty": -3, "boss": "لا تحالفات، وده قراري النهائي.", "reply": "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا كلنا.", "msg": "عرض زواج سياسي: هيبة -2، حرارة +5، دخل -600، ولاء -3"}]}]}};

// دفعة حوارات ChatGPT الأولى (استخلصها محمد 2026-12-29): 19 شخصية
// مسماة + الزعماء المنافسون + أهل السوق = 21 حوارًا و63 اختيارًا،
// تُضاف لمكتبة الـ120 الحالية دون حذف أي حوار. كل حوار رسالة واردة
// بسياق مجال الشخصية وخلفية مجالها واسمها فقط، و3 اختيارات، ورد زعيم
// يُرسل تلقائيًا، ورد شخصية، وتأثيرات تغيير (لا إجمالي) على الهيبة
// والدخل وحرارة الشرطة والولاء والقوة. تحويل الدخل الصغير لوحدات
// اللعبة: كل نقطة دخل في الجدول = 400 وحدة (+1=+400، +2=+800،
// +3=+1,200، والسالب بنفس النسبة). الهيبة 10..100، الولاء 0..100،
// الحرارة خطر لا تقل عن 0، والاختيار يُنفذ مرة واحدة (dialogue_id +
// تهدئة + تسلسل + سجل dialogue_done يمنع تكرار المكافأة لنفس الحسم).
// مدينة اللعبة فيرونا نوار، والفصول: 1-10 العودة، 11-20 السيطرة،
// 21-30 الصراع، 31-34 التوسع، 35-45 التحالفات، 46-55 حرب النفوذ،
// 56-60 العرش. توزيع الدفعة الثانية: حوار واحد لكل مستوى من 60
// مستوى و180 اختيارًا في ملف JSON لم يصل بعد، فلا يُدّعى استيراده.
// المنافسون يدخلون على دون سيلفانو وأهل السوق على
// جوزيبي كحوار إضافي باسمهم الجماعي، ودون أدريان له مدخل جديد.
const WORLD_INFO = {
  city: CITY,
  chapters: [
    { levels: "1-10", name: "العودة" },
    { levels: "11-20", name: "السيطرة" },
    { levels: "21-30", name: "الصراع" },
    { levels: "31-34", name: "التوسع" },
    { levels: "35-45", name: "التحالفات" },
    { levels: "46-55", name: "حرب النفوذ" },
    { levels: "56-60", name: "العرش" },
  ],
  level_dialogues: { per_level: 2, total_levels: 60, total_choices: 360, json_received: true, imported_dialogues: 120, imported_choices: 360, conditional_branches: 7, conditional_choices: 21 },
};
const DIALOGUE_NAMES = {
  don: "دون أدريان", vivian: "فيفيان", wise: "الحكيم", roco: "روكو",
  victor: "فيكتور", sofia: "صوفيا", clara: "كلارا", cairo: "كايرو",
  anastasia: "أناستازيا", zero: "زيرو", valeria: "فاليريا",
  chef: "الشيف", marco: "ماركو", fini: "فيني", bruno: "برونو",
  diego: "دييجو", volkov: "فولكوف", lawyer: "أليخاندرو",
  giuseppe: "جوزيبي", silvano: "سيلفانو", renata: "ريناتا",
  gabriel: "جابرييل", armsdealer: "تاجر السلاح",
};
const INCOME_POINT = 400;
// [معرف الشخصية, الاسم فقط, خلفية المجال, العنوان, الرسالة,
//  [[الاختيار, رد الزعيم, رد الشخصية, هيبة, دخل بالنقاط, حرارة, ولاء, قوة] x3]]
const CHATGPT_DIALOGUE_BATCH = [
["don","دون أدريان","office","حوار الزعيم والعائلة","سيدي، هناك أشخاص بدأوا يتحدثون كثيرًا عن قراراتك. بعضهم ينتظر خطأً منك، والبعض الآخر يريد معرفة إن كنت ما زلت تسيطر على الأمور.",[
["دعهم يتحدثون، الأفعال ستجيب.","لن أضيع وقتي في الرد على الكلام.","هذا ما كنت أنتظره منك، سيدي.",2,0,0,3,2],
["اعرف من يتحدث وماذا يريد.","أريد معرفة الحقيقة قبل اتخاذ أي قرار.","سأعود إليك بمعلومات واضحة.",1,0,0,1,2],
["أوقف كل من يتجاوز حدوده.","لن أسمح بالفوضى داخل عائلتي.","حاضر، لكن الحزم الزائد قد يثير التوتر.",1,0,2,-2,1]]],
["vivian","فيفيان","office","سمعة المدينة","سيدي، سمعت أحاديث كثيرة في المدينة. الناس لا يتحدثون عن المال فقط، بل عن اسمك أيضًا. سمعتك أصبحت موضوعًا مهمًا بينهم.",[
["اجعلي اسمي مرتبطًا بالاحترام.","أريد أن يتحدث الناس عن كلمتي ووعودي.","سأحرص على أن تصل الرسالة بالطريقة الصحيحة.",2,1,0,2,1],
["لا أهتم بما يقوله الناس.","لدينا أمور أهم من الشائعات.","كما تريد، لكن السمعة لا تُبنى وحدها.",0,0,0,0,0],
["أريد تقريرًا عما يُقال.","لن أتخذ قرارًا بناءً على كلام مجهول.","سأميز لك بين الحقيقة والمبالغة.",1,0,0,1,1]]],
["wise","الحكيم","office","عقل قبل القوة","يا بني، القوة التي لا يصاحبها عقل تتحول إلى عبء. أمامك قرار، لكن عليك أن تفكر في نتيجته قبل أن تفكر في مكسبه.",[
["سأدرس كل الاحتمالات أولًا.","لن أسمح للعجلة أن تقود قراراتي.","إجابة رجل يعرف قيمة موقعه.",2,0,-1,2,1],
["الفرص لا تنتظر أحدًا.","سأتحمل مسؤولية قراري.","الشجاعة جيدة، لكن لا تجعلها تهورًا.",-1,2,1,0,1],
["أخبرني برأيك بصراحة.","أريد نصيحة لا مجاملة.","إذن اسمع جيدًا، ثم قرر بنفسك.",1,0,0,2,1]]],
["roco","روكو","bikers","خلاف العائلة","سيدي، هناك اختلاف في وجهات النظر بين بعض أفراد العائلة. لم يصل الأمر إلى مشكلة كبيرة، لكن تركه دون حل ليس فكرة جيدة.",[
["اجمعهم واستمع للجميع.","لن أظلم أحدًا قبل أن أسمع كلامه.","قرار عادل. سأرتب الأمر.",2,0,0,4,1],
["أريد حلًا سريعًا دون ضجة.","العائلة لا تحتاج إلى خلافات طويلة.","سأعمل على تهدئة الأمور.",1,0,0,2,1],
["كل شخص يتحمل نتيجة تصرفه.","لن أسمح بتكرار الخلاف.","وصلت رسالتك، سيدي.",-1,0,1,-3,2]]],
["victor","فيكتور","mercenary","حسابات الفرصة","لدينا فرصة لتحسين وضعنا المالي، لكن النجاح يحتاج إلى حسابات دقيقة. لا أريد أن ندخل في التزام لا نعرف عواقبه.",[
["أريد الأرقام كاملة قبل الموافقة.","لا أوقع على شيء لا أفهم تفاصيله.","سأجهز لك الحسابات بالتفصيل.",1,1,0,1,1],
["استغل الفرصة بحساب.","المكسب مهم، لكن الخسارة ليست مقبولة.","سأختار المسار الأقل مخاطرة.",1,3,0,0,1],
["ارفضها الآن.","لن ندخل في مخاطرة غير محسوبة.","قرار حذر، سأغلق الموضوع.",0,-1,0,1,0]]],
["sofia","صوفيا","hospital","توتر المقربين","هناك توتر بين بعض الأشخاص المقربين منك. الجميع يراقب طريقة تعاملك مع الموقف، وأي كلمة منك قد تغيّر الأجواء.",[
["سأتحدث معهم بهدوء.","لا أريد أن يتحول الاختلاف إلى عداوة.","هذا سيجعلهم يشعرون أنك تسمعهم.",2,0,0,3,1],
["ليلتزم كل شخص بمكانه.","النظام داخل العائلة ليس اختياريًا.","رسالة واضحة، لكنها قد تزيد التوتر.",1,0,0,-2,2],
["امنحيني وقتًا لأفكر.","لن أقرر وأنا غاضب.","أحيانًا يكون الانتظار أفضل قرار.",1,0,0,1,0]]],
["clara","كلارا","hospital","شكوى غير مؤكدة","سيدي، وصلني أن بعض الأشخاص غير راضين عن طريقة التعامل الأخيرة. لا أعرف إن كانت شكوى حقيقية أم مجرد كلام، لكن من الأفضل ألا نتجاهلها.",[
["تحققي من الشكوى.","أريد الحقيقة دون مبالغة.","سأعود إليك بما تأكدت منه.",2,0,0,2,1],
["لا تشغلي نفسك بالشائعات.","لن نطارد كل كلمة تُقال.","كما تريد، لكن أتمنى ألا تكون هناك مشكلة.",0,0,0,-1,0],
["استمعي إلى أصحاب الشكوى.","أريد أن يشعر الجميع بأن صوتهم مسموع.","سأتعامل مع الأمر بحذر واحترام.",1,0,-1,3,0]]],
["cairo","كايرو","garage","تحركات المدينة","سيدي، المدينة تتحرك بسرعة. هناك تغييرات في الأجواء، وبعض المنافسين يحاولون معرفة اتجاه قراراتك القادمة.",[
["راقب التغييرات دون تدخل.","المعلومات أولًا، والقرار لاحقًا.","سأتابع التطورات.",1,0,0,1,2],
["نحتاج إلى التحرك تجاريًا.","لا أريد أن نفقد فرصتنا.","سأبحث عن أفضل الخيارات المتاحة.",1,3,0,1,1],
["لا أريد أي تصرف متسرع.","نحافظ على استقرارنا.","مفهوم، سألتزم بالتوجيهات.",1,0,-1,1,0]]],
["anastasia","أناستازيا","range","معلومات تحتاج مراجعة","سيدي، لدي معلومات تحتاج إلى مراجعة. بعضها مؤكد وبعضها لا يزال مجرد إشارات. أريد أن أعرف كيف تفضل التعامل معها.",[
["لا أريد إلا المعلومات المؤكدة.","لا تبني قراراتي على التخمين.","سأفصل المؤكد عن غير المؤكد.",2,0,-1,1,2],
["اعرضي كل ما لديك.","أريد الصورة كاملة.","سأضع كل التفاصيل أمامك.",1,0,1,1,2],
["احتفظي بالمعلومات حتى نحتاجها.","ليس كل شيء يحتاج إلى قرار فوري.","سأحفظ التقرير وأنتظر توجيهك.",0,0,0,1,1]]],
["zero","زيرو","screens","خلل المعلومات","سيدي، هناك خلل في بعض المعلومات المتداولة. لا يمكن الاعتماد على كل ما يصل إلينا، وأعتقد أن مراجعة التفاصيل ستجنبنا أخطاء مكلفة.",[
["راجع المعلومات من البداية.","لا أقبل أن تُبنى قراراتي على بيانات خاطئة.","سأعيد التحقق من كل التفاصيل.",2,0,-1,1,2],
["أعطني النتيجة المختصرة.","لا أحتاج إلى تفاصيل لا تؤثر في القرار.","سأقدم لك خلاصة واضحة.",1,0,0,0,1],
["لا تتخذ أي إجراء قبل موافقتي.","كل خطوة مهمة يجب أن تكون محسوبة.","تعليمات واضحة، سيدي.",1,0,0,1,1]]],
["valeria","فاليريا","casino","موقف منتظر","سيدي، هناك أشخاص ينتظرون موقفك. الصمت قد يُفهم بأكثر من طريقة، والكلمة المناسبة في الوقت المناسب قد تصنع فرقًا كبيرًا.",[
["اختاري كلمات واضحة ومحترمة.","لا أريد وعودًا لا نستطيع الوفاء بها.","سأوصل موقفك دون مبالغة.",2,1,0,2,1],
["اتركي الأمور كما هي.","لن أتكلم لمجرد إرضاء الآخرين.","أحيانًا يكون الصمت رسالة أيضًا.",0,0,0,0,0],
["أريد موقفًا حاسمًا.","يجب أن يعرف الجميع حدود التعامل.","سأوصل موقفك بوضوح.",1,0,1,-1,2]]],
["chef","الشيف","kitchen","مراجعة المصروفات","سيدي، الأمور تسير بشكل جيد، لكن هناك بعض المصروفات التي تحتاج إلى مراجعة. يمكننا تحسين الإدارة دون التأثير على جودة العمل.",[
["حافظ على الجودة وراجع التكاليف.","لا نريد توفيرًا يضر بسمعتنا.","هذا ما سأفعله، سيدي.",1,2,0,1,0],
["قلل المصروفات فورًا.","يجب أن تكون الإدارة أكثر كفاءة.","سأخفض الهدر دون المساس بالأساسيات.",0,3,0,0,0],
["لا تغير شيئًا الآن.","الاستقرار أهم من التغيير المتسرع.","كما تريد، سأستمر بنفس النظام.",0,0,0,1,0]]],
["marco","ماركو","bank","أولويات الموارد","سيدي، أرى أن أمامنا فرصة لتحسين موقفنا. لكن علينا تحديد الأولويات حتى لا تتوزع الموارد على أكثر من اتجاه.",[
["حدد الأولويات الأكثر أهمية.","لن نشتت مواردنا.","سأرتبها وفق العائد والأهمية.",1,2,0,1,2],
["نحتاج إلى توسيع نفوذنا.","التقدم يحتاج إلى تخطيط.","سأدرس الإمكانيات المتاحة.",2,1,1,1,3],
["حافظ على الموجود.","لا نغامر باستقرارنا.","مفهوم، سأركز على الحفاظ على الوضع.",1,0,-1,2,0]]],
["fini","فيني","port","التزامات قريبة","سيدي، هناك بعض الالتزامات التي اقترب موعدها. أريد معرفة الأولوية حتى لا يحدث ارتباك في الحسابات.",[
["رتب الالتزامات حسب الأهمية.","كل التزام يجب أن يُراجع بعناية.","سأضع لك ترتيبًا واضحًا.",1,2,0,1,1],
["أنهِ الأمور المستحقة أولًا.","لا نترك التزاماتنا معلقة.","سأبدأ بالأمور الأكثر إلحاحًا.",2,-1,0,2,1],
["أوقف الإنفاق غير الضروري.","نحتاج إلى ضبط المصروفات.","سأراجع كل بند.",1,3,0,0,0]]],
["bruno","برونو","port","موقف الخلاف","سيدي، بعض أفراد العائلة يريدون معرفة موقفك من الخلاف الأخير. ينتظرون منك كلمة واحدة حتى يعرفوا كيف يتصرفون.",[
["لا أقبل ظلم أحد.","سأسمع الجميع قبل إصدار الحكم.","هذه رسالة ستطمئن الكثيرين.",2,0,0,4,1],
["القرار النهائي لي.","لن يتحول الخلاف إلى تحدٍ لسلطتي.","وصلت الرسالة بوضوح.",2,0,1,-1,2],
["أغلقوا الموضوع وابدؤوا من جديد.","لا أريد أن نبقى أسرى خلاف قديم.","سأساعد على إعادة الهدوء.",1,0,-1,3,0]]],
["diego","دييجو","police","معنويات المجموعة","سيدي، ألاحظ أن بعض القرارات الأخيرة أثرت على معنويات المجموعة. أعتقد أن الحديث المباشر قد يساعد على إعادة الثقة.",[
["تحدث معهم واستمع إليهم.","أريد معرفة ما يقلقهم.","سأبدأ بالحديث معهم.",2,0,0,4,1],
["النتائج أهم من المشاعر.","الجميع مسؤول عن أداء دوره.","سأوصل لهم موقفك.",-1,1,0,-3,1],
["أعطهم فرصة لإثبات أنفسهم.","الثقة تُمنح لمن يستحقها.","سيكون لذلك أثر جيد.",2,1,0,3,2]]],
["volkov","فولكوف","court","قدرات وحدود","سيدي، الاستقرار لا يعني الضعف. من الأفضل أن نعرف قدراتنا وحدودنا قبل اتخاذ أي قرار يؤثر على موقفنا.",[
["أريد تقييمًا دقيقًا لقدراتنا.","القوة الحقيقية تبدأ بمعرفة الواقع.","سأقدم تقييمًا بلا مجاملة.",2,0,0,1,3],
["نحتاج إلى إظهار قوتنا.","لا أريد أن يظن أحد أننا مترددون.","سأعمل ضمن حدود توجيهاتك.",2,0,2,1,2],
["تجنب التصعيد.","لا نبحث عن مشكلة لا نحتاجها.","الحكمة أحيانًا أقوى من المواجهة.",1,0,-2,2,0]]],
["lawyer","أليخاندرو","court","علاقات واضحة","سيدي، هناك فرصة لتحسين العلاقات مع بعض الأطراف. لكن النجاح يعتمد على الوضوح والالتزام بالكلمة.",[
["ابدأ بحوار محترم وواضح.","لا أريد وعودًا غامضة.","سأبدأ بطريقة تحفظ احترام الجميع.",2,2,-1,2,1],
["أريد معرفة المكاسب أولًا.","العلاقات يجب أن تحقق مصلحة واضحة.","سأحدد لك الفوائد والتكاليف.",1,3,0,1,1],
["لا تدخل في أي التزام.","لن نتعهد بشيء قبل المراجعة.","سأنتظر قرارك النهائي.",1,0,0,1,0]]],
["giuseppe","جوزيبي","market","نتائج حقيقية","سيدي، العائلة تراقب ما يحدث. الناس لا تريد وعودًا كثيرة، بل تريد أن ترى أن القرارات لها نتائج حقيقية.",[
["سأثبت ذلك بالأفعال.","لن أعد بما لا أستطيع تنفيذه.","هذا ما يجعل الناس تحترمك.",3,1,0,3,2],
["أريد التزام الجميع أولًا.","المسؤولية مشتركة داخل العائلة.","سأذكر الجميع بواجباتهم.",1,0,0,1,2],
["الوقت سيكشف كل شيء.","لن أتسرع في إصدار الوعود.","أتمنى ألا يطول الانتظار.",-1,0,0,-2,0]]],
["silvano","الزعماء المنافسون","rival","نفوذ المدينة","سمعنا أنك أصبحت تتحرك بثقة أكبر. لكن المدينة لا تتسع دائمًا لأكثر من صاحب نفوذ واحد.",[
["لكل شخص مكانه، ولن أتنازل عن موقعي.","أنا أعرف قيمة ما بنيته.","سنرى إن كانت أفعالك تساوي كلماتك.",2,0,1,1,2],
["لا أبحث عن عداوة بلا مصلحة.","يمكننا التعامل بعقلانية.","ربما يكون الحوار أفضل من الخلاف.",1,2,-1,1,0],
["لن أقبل الاستفزاز.","احترامي ليس ضعفًا.","وصلت رسالتك.",1,0,2,-1,2]]],
["giuseppe","أهل السوق","market","أوضاع السوق","سيدي، أصحاب المحلات يريدون معرفة موقفك من أوضاع السوق. هناك قلق من تراجع النشاط، والجميع ينتظر قرارًا واضحًا.",[
["استقرار السوق مصلحة للجميع.","نريد مدينة تعمل دون اضطراب.","هذا موقف يطمئن التجار.",2,2,-1,3,1],
["راجعوا أوضاعكم المالية.","كل شخص مسؤول عن حساباته.","كنا ننتظر دعمًا أكبر.",-1,1,0,-2,0],
["سأراجع المطالب قبل اتخاذ قرار.","لن أعد بشيء قبل دراسة الأمر.","ننتظر ما ستقرره.",1,0,0,2,0]]],
];
function dialogueResultMsg(title, eff) {
  const parts = [];
  const add = (label, v) => { if (v) parts.push(label + " " + (v > 0 ? "+" : "") + v.toLocaleString("en-US")); };
  add("هيبة", eff.prestige); add("دخل", eff.money); add("حرارة", eff.heat);
  add("ولاء", eff.loyalty); add("قوة", eff.power);
  return title + ": " + (parts.length ? parts.join("، ") : "بدون تغيير في المؤشرات");
}
for (const [charId, from, scene, title, text, rows] of CHATGPT_DIALOGUE_BATCH) {
  if (!DIALOGUE_LIBRARY[charId]) {
    DIALOGUE_LIBRARY[charId] = { from, scene, items: [] };
  }
  const slug = from === "الزعماء المنافسون" ? "rivals" : from === "أهل السوق" ? "market" : charId;
  DIALOGUE_LIBRARY[charId].items.push({
    id: "cg-" + slug + "-1", title, from, scene, text, batch: "chatgpt-1",
    choices: rows.map((r) => r[0]),
    effects: rows.map((r) => {
      const eff = { prestige: r[3], money: r[4] * INCOME_POINT, heat: r[5],
        loyalty: r[6], power: r[7], boss: r[1], reply: r[2] };
      eff.msg = dialogueResultMsg(title, eff);
      return eff;
    }),
  });
}


// جابرييل وتاجر السلاح: اعتمدهما محمد باللايك في 2026-12-31،
// وأول حوار لكل واحد هو نص واختيارات الكارت المعتمد نفسه.
const APPROVED_NEW_CHARACTER_DIALOGUES = {
  gabriel: { from: "جابرييل", scene: "office", items: [
    ["خبر يغير الموازين","عندي خبر يغيّر موازين المدينة الليلة... تسمعه هنا ولا في مكان آمن؟",[["اسمعك هنا",3,800,-2,3,2],["نروح مكان آمن",2,400,-3,2,1],["الخبر يستنى للصبح",-2,-600,3,-2,-1]]],
    ["اسم في الظل","في اسم جديد بيتحرك في الظل وبيجمع رجالة حوالينه. أراقبه ولا أواجهه برسالة؟",[["راقبه واجمع الدليل",3,600,-2,3,2],["ابعت رسالة تحذير",2,0,1,1,2],["سيبه يكبر وبعدين نشوف",-2,-500,4,-2,-1]]],
    ["اجتماع مغلق","رجل أعمال طلب يقابلك بعيد عن العيون، وعنده عرض ممكن يفتح باب نفوذ جديد.",[["قابلْه بشروطي",3,1500,0,2,2],["ابعت مندوب الأول",2,800,-1,2,1],["ارفض أي اجتماع سري",-1,-400,1,-1,0]]],
    ["تسريب محسوب","لو سربنا خبر صغير في الوقت الصح، المنافسين هيتخانقوا مع بعض بدل ما يتحدوا علينا.",[["سرب الخبر بحساب",3,1000,-2,2,2],["خلي الخبر عندنا",2,0,-1,2,1],["انشر كل حاجة فورًا",-2,-700,5,-3,-1]]],
    ["ثقة غالية","مصدر مهم طلب حماية وضمان قبل ما يسلمنا أسماء اللي بيحركوا السوق من ورا الستار.",[["اديله الحماية والضمان",3,900,-2,4,2],["اختبره بمعلومة صغيرة",2,500,-1,2,1],["ارفض وهدده",-3,-800,4,-4,-2]]],
    ["ليلة القرار","كل الخيوط وصلت لنقطة واحدة يا زعيم. خطوة واحدة صح ترفع اسمك فوق الكل.",[["نفذ الخطة بهدوء",3,1800,-2,3,3],["استنى تأكيد أخير",2,700,-1,2,1],["اتحرك بعنف قدام الكل",-2,-900,6,-3,-1]]],
  ]},
  armsdealer: { from: "تاجر السلاح", scene: "mercenary", items: [
    ["الشحنة وصلت","الشحنة وصلت يا زعيم... تختار القوة ولا السرعة ولا التخفي؟",[["القوة أولًا",3,800,2,2,3],["السرعة أهم",2,1200,1,2,2],["التخفي يكسب",3,600,-3,3,2]]],
    ["معدات الرجالة","رجالتك محتاجين تجهيز يليق باسم العائلة. أجهز الكل ولا النخبة بس؟",[["جهز النخبة أولًا",3,700,0,3,3],["جهز الكل على دفعات",2,400,1,3,2],["أجل التجهيز",-2,-600,2,-3,-2]]],
    ["طريق آمن","في طريقين للتوريد: واحد سريع ومكشوف، والتاني أبطأ ومحدش يعرفه.",[["الطريق الآمن مهما طال",3,800,-3,3,2],["السريع بحراسة مضاعفة",2,1300,3,1,3],["من غير حراسة وخلاص",-3,-1000,6,-4,-2]]],
    ["صفقة نادرة","وصلتني معدات نادرة بسعر لقطة، بس لازم القرار الليلة قبل ما تروح لغيرنا.",[["اشتري بعد الفحص",3,1500,-1,2,3],["خد جزء صغير للتجربة",2,700,0,2,2],["ارفض من غير فحص",-1,-400,1,-1,0]]],
    ["سمعة السوق","التجار بيراقبوا كلمتك. لو دفعنا في معادنا، الباب هيتفتح لنا دايمًا.",[["ادفع في المعاد",3,900,-1,4,2],["تفاوض على مهلة قصيرة",2,500,0,2,1],["ماطل وهدد",-3,-900,4,-4,-2]]],
    ["جاهزية العائلة","كل حاجة جاهزة يا زعيم. نوزع المعدات دلوقتي ولا نخزنها ليوم المواجهة؟",[["وزع على النخبة وخزن الباقي",3,1200,-1,3,3],["خزن الكل في مكان آمن",2,600,-2,2,2],["وزع الكل قدام الكل",-2,-800,6,-3,-1]]],
  ]},
};
for (const [charId, lib] of Object.entries(APPROVED_NEW_CHARACTER_DIALOGUES)) {
  DIALOGUE_LIBRARY[charId] = { from: lib.from, scene: lib.scene, items: lib.items.map(([title, text, rows], i) => ({
    id: charId + "-" + (i + 1), title, from: lib.from, scene: lib.scene, text,
    choices: rows.map((r) => r[0]),
    effects: rows.map((r) => {
      const eff = { prestige: r[1], money: r[2], heat: r[3], loyalty: r[4], power: r[5],
        boss: r[0] + "، وده قراري النهائي.",
        reply: r[1] > 0 ? "تمام يا زعيم، هنفذها زي ما أمرت بالظبط." : "زي ما تأمر يا زعيم.. بس النتيجة هتوجعنا.",
        msg: "" };
      eff.msg = dialogueResultMsg(title, eff);
      return eff;
    }),
  })) };
}


// دفعة JSON مستويات 1-60 المستوردة فعليًا من ملف محمد
// DONDARO_dialogues_levels_1_60_0_7e9z.json: 60 حوارًا، حوار واحد
// لكل مستوى، 180 اختيارًا (3 لكل حوار)، فصول العودة/السيطرة/الصراع/
// التوسع/التحالفات/حرب النفوذ/العرش. تُضاف دون حذف مكتبة الحوارات
// الحالية. الدخل في الملف وحدات فعلية داخل اللعبة كما هو. الأدوار
// ثابتة بمجالاتها وخلفياتها، فولكوف للمحكمة بلا قاض جديد، والخيانة
// بتحقق ودليل لا شك، والحرارة تؤثر قانونيًا عبر دييجو/أليخاندرو/
// فولكوف. كل حوار مستوى يُحسم مرة واحدة بالتسلسل ولا مكافأة مرتين.
// [المستوى, الفصل, معرف الشخصية, الاسم فقط, الخلفية, الرسالة,
//  [[الاختيار, رد الزعيم, رد الشخصية, هيبة, دخل, حرارة, ولاء, قوة] x3]]
const LEVEL_DIALOGUES = [[1,"العودة","wise","الحكيم","office","في بداية العودة، الأولوية لترتيب الوضع وفهم ما يحتاج إلى إصلاح. أحتاج توجيهك بخصوص النصائح.",[["لا تجعل الغضب يختار بدلًا منك.","سأسمع النصيحة ثم أقرر.","من يملك نفسه يملك قراره.",2,0,-1,3,1],["الهيبة تُبنى بالعدل والثبات.","لن أخلط الخوف بالاحترام.","هذه بداية زعامة تدوم.",3,0,-1,4,1],["حين يقل الولاء، اسأل عن السبب.","أريد إصلاح الخلل قبل العقاب.","من يسمع مبكرًا يتجنب خسارة كبيرة.",2,0,-1,4,1]]],[2,"العودة","vivian","فيفيان","office","في بداية العودة، الأولوية لترتيب الوضع وفهم ما يحتاج إلى إصلاح. أحتاج توجيهك بخصوص المكتب والصفقات.",[["راجعي العقود قبل التوقيع.","لا صفقة بلا شروط واضحة.","سأرتب الملفات وأحدد نقاط التفاوض.",2,1500,-1,2,1],["قدمي عرضًا متوازنًا.","نريد مكسبًا يستمر، لا صفقة عابرة.","سأعيد صياغة العرض.",1,1000,0,2,1],["ارفعي تقريرًا عن الالتزامات.","أريد معرفة ما علينا قبل ما لنا.","سأقدم ملخصًا دقيقًا.",2,500,-1,2,0]]],[3,"العودة","cairo","كايرو","garage","في بداية العودة، الأولوية لترتيب الوضع وفهم ما يحتاج إلى إصلاح. أحتاج توجيهك بخصوص المرآب.",[["افحص المركبات وسجل الأعطال.","لا أريد مفاجآت في التشغيل.","سأرسل قائمة الصيانة.",1,-500,-1,1,1],["رتب الإصلاحات حسب الأولوية.","نصلح الضروري أولًا.","سأوزع العمل حسب الحالة.",1,1000,0,1,1],["لا تستخدم مركبة غير آمنة.","سلامة التشغيل فوق السرعة.","لن تخرج أي مركبة قبل الفحص.",2,-500,-2,2,0]]],[4,"العودة","clara","كلارا","hospital","في بداية العودة، الأولوية لترتيب الوضع وفهم ما يحتاج إلى إصلاح. أحتاج توجيهك بخصوص المستشفى.",[["راجعي حالة المريض والملف الطبي أولًا.","سلامة الناس ليست مجالًا للمساومة.","سأراجع الملف وأبلغك بما تسمح به الإجراءات.",2,500,-1,2,0],["وفّري الاحتياجات الطبية الضرورية.","لن نؤخر الرعاية بسبب الحسابات.","سأرتب الأولويات الطبية.",1,-500,-1,3,0],["أريد تقريرًا واضحًا عن المصروفات.","نحافظ على الخدمة ونوقف الهدر.","سأقدم كشفًا مفصلًا.",1,1000,0,1,0]]],[5,"العودة","diego","دييجو","police","وصلتني ملاحظة جديدة تخص ضابط الشرطة. أريد توجيهك قبل أن أرتب الخطوة التالية.",[["أراجع السجل وأطلب الوقائع المؤكدة.","لن أتحرك قبل اكتمال الصورة.","هذا يحمي القرار من الخطأ.",2,0,-2,1,1],["أريد تقريرًا رسميًا عن مستوى الاشتباه.","أرسل التقرير عبر القنوات القانونية.","سأرفع لك ما ثبت فقط.",1,0,-1,1,1],["لا تصعّد الموقف بلا سبب.","أبقِ التعامل مهنيًا وهادئًا.","سأمنع التصعيد غير الضروري.",1,0,-2,2,0]]],[6,"العودة","roco","روكو","bikers","وصلني أن أحد أفراد المجموعة لا يلتزم بما اتفقنا عليه. هل نتحقق قبل الحكم؟",[["تحقق بهدوء ولا تتهم أحدًا بلا دليل.","لن أظلم أحدًا بسبب إشاعة.","سأراجع الوقائع وأحفظ حق الجميع.",2,0,-1,3,1],["اسمع منه مباشرة.","أريد تفسيرًا قبل أي قرار.","سأطلب توضيحًا رسميًا.",1,0,0,2,0],["اقطع الثقة فورًا.","لن أترك التهاون يتكرر.","سأنفذ توجيهك، لكن القرار قد يضعف الثقة.",-1,0,1,-4,1]]],[7,"العودة","chef","الشيف","kitchen","هناك نقطة تحتاج إلى حسم في المطبخ. أفضّل قرارًا واضحًا يمكن تنفيذه ومراجعته.",[["راجع المخزون والهدر اليومي.","الجودة لا تعني الإسراف.","سأوازن بين الجودة والتكلفة.",1,1000,0,1,0],["لا تقدم شيئًا قبل التأكد من سلامته.","سلامة الطعام خط أحمر.","سأراجع التخزين والتحضير.",2,-500,-1,2,0],["حافظ على مستوى الخدمة.","السمعة تبدأ من التفاصيل.","سأتابع الجودة بنفسي.",1,500,0,2,0]]],[8,"العودة","marco","ماركو","bank","في بداية العودة، الأولوية لترتيب الوضع وفهم ما يحتاج إلى إصلاح. أحتاج توجيهك بخصوص البنك.",[["أريد كشف التدفقات والالتزامات.","كل رقم يجب أن يكون قابلًا للمراجعة.","سأرسل كشفًا منظمًا.",2,1000,-1,1,1],["افصل الحسابات وسجل كل حركة.","الوضوح يحمي المال والسمعة.","سأراجع السجلات وأطابق الأرصدة.",2,500,-1,2,1],["لا تعتمد أي تحويل غير موثق.","أوقف المعاملة حتى التحقق.","سأعلّقها وأرفع تقريرًا.",2,-500,-2,2,0]]],[9,"العودة","sofia","صوفيا","hospital","في بداية العودة، الأولوية لترتيب الوضع وفهم ما يحتاج إلى إصلاح. أحتاج توجيهك بخصوص المستشفى.",[["تأكدي من مواعيد العلاج والمتابعة.","لا أريد أن يسقط أحد من الحسابات.","سأتابع الحالات وأبلغك بالتطورات.",2,-500,-1,3,0],["عالجي الشكوى وفق النظام.","اسمعي المريض قبل الحكم.","سأوثق الشكوى وأتابع حلها.",2,0,-1,3,0],["نظمي العمل بين الأقسام.","الارتباك يضر المرضى والسمعة.","سأعيد ترتيب جدول العمل.",1,500,0,2,0]]],[10,"العودة","victor","فيكتور","mercenary","قبل إغلاق هذا الجزء من العودة، أحتاج قرارك بشأن المرتزقة. يجب أن نراجع النتيجة قبل الانتقال إلى القرار التالي.",[["راجع شروط العقد والتكلفة والمخاطر.","لا التزام قبل وضوح الشروط.","سأعيد تدقيق البنود.",2,-500,-1,1,2],["أوقف أي تصرف خارج الاتفاق.","كل طرف مسؤول عن التزامه.","سأبلغ المجموعة بالتعليمات.",1,0,1,1,2],["قارن الكلفة بالمنفعة قبل التجديد.","لن ندفع مقابل وعود فارغة.","سأقدم مقارنة بالأرقام.",1,1500,0,1,1]]],[11,"السيطرة","giuseppe","جوزيبي","market","في مرحلة السيطرة، المطلوب تثبيت الإدارة وتقليل الارتباك. أحتاج توجيهك بخصوص السوق والإتاوات.",[["راجع حسابات التجار والرسوم المعلنة قانونيًا.","أريد دخلًا واضحًا بلا ابتزاز.","سأوثق الإيرادات وأوقف أي تحصيل غير مشروع.",2,1500,-2,3,1],["استمع لشكاوى أصحاب المحلات.","الاحترام يحفظ السوق.","سأجمع الملاحظات وأرفعها.",2,500,-1,4,0],["أوقف أي رسم غير متفق عليه.","لن أسمح أن يتحول السوق إلى عبء.","سأراجع الحسابات وأصححها.",2,-500,-2,3,0]]],[12,"السيطرة","fini","فيني","port","في مرحلة السيطرة، المطلوب تثبيت الإدارة وتقليل الارتباك. أحتاج توجيهك بخصوص الميناء.",[["راجع جدول الشحنات والتصاريح.","لا أريد تعطيلًا بسبب ورقة ناقصة.","سأطابق المستندات قبل اعتماد الجدول.",1,1000,-1,1,1],["وثّق كل رسوم وخدمة.","لا رسوم مجهولة في حساباتنا.","سأرسل كشفًا مفصلًا.",2,1500,-1,2,1],["عالج التأخير عبر الإجراءات الرسمية.","لا نزيد المشكلة بتصرف متسرع.","سأتابع مع الجهات المختصة.",1,-500,-2,2,0]]],[13,"السيطرة","bruno","برونو","port","في مرحلة السيطرة، المطلوب تثبيت الإدارة وتقليل الارتباك. أحتاج توجيهك بخصوص الميناء.",[["راجع سلامة المخازن وحركة البضائع.","لا أقبل فقدانًا بسبب الإهمال.","سأراجع الجرد والتسليم.",1,1000,-1,1,1],["أوقف أي شحنة ناقصة المستندات.","لا نغامر بسمعة العمل.","سأعزل المعاملة لحين اكتمالها.",2,-500,-2,2,0],["نظم تسليم البضائع بمواعيد واضحة.","الالتزام يحفظ الدخل.","سأعيد ترتيب جدول التسليم.",1,1500,0,1,1]]],[14,"السيطرة","anastasia","أناستازيا","range","هناك نقطة تحتاج إلى حسم في الرماية. أفضّل قرارًا واضحًا يمكن تنفيذه ومراجعته.",[["راجعي قواعد السلامة والتجهيز.","لا أقبل الإهمال في التدريب.","سأراجع الالتزام وأرفع النتيجة.",2,0,-1,1,2],["أريد تقييمًا فنيًا لا استعراضًا.","الانضباط أهم من الكلام.","سأقدم تقييمًا موضوعيًا.",1,0,0,1,2],["أوقفي التدريب عند أي مخالفة سلامة.","لا مكسب يبرر إصابة أحد.","سأوقف النشاط وأوثق المخالفة.",2,-500,-2,2,0]]],[15,"السيطرة","zero","زيرو","screens","وصلتني ملاحظة جديدة تخص الهاكر. أريد توجيهك قبل أن أرتب الخطوة التالية.",[["افحص سلامة الأنظمة وسجلات الدخول.","احمِ البيانات ولا تتجاوز القانون.","سأراجع السجلات وأغلق الثغرات المصرح بها.",2,500,-2,1,2],["اعزل الحساب المشبوه واحفظ الأدلة.","لا تحذف شيئًا قد نحتاجه للتحقق.","سأحفظ السجلات وأبلغك.",2,0,-2,1,2],["لا تنفذ أي اختراق أو مراقبة غير مصرح بها.","لن نعرّض الجميع لمشكلة قانونية.","واضح. سألتزم بالفحص الدفاعي.",2,0,-3,2,1]]],[16,"السيطرة","lawyer","أليخاندرو","court","في مرحلة السيطرة، المطلوب تثبيت الإدارة وتقليل الارتباك. أحتاج توجيهك بخصوص المحاماة.",[["راجع الأدلة قبل تقديم المذكرة.","لا نستخدم معلومة غير موثقة.","سأدقق المستندات وأحدد النواقص.",2,-500,-2,2,1],["اطلب تأجيلًا قانونيًا إن كان له سند.","نريد وقتًا كافيًا للدفاع الصحيح.","سأقدم الطلب وفق الأصول.",1,-500,-1,1,0],["لا تتواصل مع الشهود خارج الإطار القانوني.","أي تجاوز قد يضر بالقضية.","سأحافظ على سلامة الإجراءات.",2,0,-3,2,0]]],[17,"السيطرة","volkov","فولكوف","court","في مرحلة السيطرة، المطلوب تثبيت الإدارة وتقليل الارتباك. أحتاج توجيهك بخصوص المحكمة.",[["أرسل المستندات للمراجعة القضائية.","لا أريد ضغطًا على المحكمة.","سأرفع الملف عبر الإجراء القانوني.",2,-500,-2,2,1],["التزم بالحكم والإجراءات.","القانون ليس أداة للانتقام.","سأضمن احترام القرار.",2,0,-3,3,0],["أريد معرفة أثر القضية على موقفنا.","أعطني تقييمًا قانونيًا واضحًا.","سأوضح المخاطر والخيارات المشروعة.",1,0,-1,1,1]]],[18,"السيطرة","diego","دييجو","police","في مرحلة السيطرة، المطلوب تثبيت الإدارة وتقليل الارتباك. أحتاج توجيهك بخصوص ضابط الشرطة.",[["أراجع السجل وأطلب الوقائع المؤكدة.","لن أتحرك قبل اكتمال الصورة.","هذا يحمي القرار من الخطأ.",2,0,-2,1,1],["أريد تقريرًا رسميًا عن مستوى الاشتباه.","أرسل التقرير عبر القنوات القانونية.","سأرفع لك ما ثبت فقط.",1,0,-1,1,1],["لا تصعّد الموقف بلا سبب.","أبقِ التعامل مهنيًا وهادئًا.","سأمنع التصعيد غير الضروري.",1,0,-2,2,0]]],[19,"السيطرة","clara","كلارا","hospital","في مرحلة السيطرة، المطلوب تثبيت الإدارة وتقليل الارتباك. أحتاج توجيهك بخصوص المستشفى.",[["راجعي حالة المريض والملف الطبي أولًا.","سلامة الناس ليست مجالًا للمساومة.","سأراجع الملف وأبلغك بما تسمح به الإجراءات.",2,500,-1,2,0],["وفّري الاحتياجات الطبية الضرورية.","لن نؤخر الرعاية بسبب الحسابات.","سأرتب الأولويات الطبية.",1,-500,-1,3,0],["أريد تقريرًا واضحًا عن المصروفات.","نحافظ على الخدمة ونوقف الهدر.","سأقدم كشفًا مفصلًا.",1,1000,0,1,0]]],[20,"السيطرة","sofia","صوفيا","hospital","قبل إغلاق هذا الجزء من السيطرة، أحتاج قرارك بشأن المستشفى. يجب أن نراجع النتيجة قبل الانتقال إلى القرار التالي.",[["تأكدي من مواعيد العلاج والمتابعة.","لا أريد أن يسقط أحد من الحسابات.","سأتابع الحالات وأبلغك بالتطورات.",2,-500,-1,3,0],["عالجي الشكوى وفق النظام.","اسمعي المريض قبل الحكم.","سأوثق الشكوى وأتابع حلها.",2,0,-1,3,0],["نظمي العمل بين الأقسام.","الارتباك يضر المرضى والسمعة.","سأعيد ترتيب جدول العمل.",1,500,0,2,0]]],[21,"الصراع","roco","روكو","bikers","حرارة الشرطة ارتفعت، وأي خطوة غير محسوبة قد تزيد التدقيق.",[["أوقف التصعيد والتزم بالإجراءات.","لن أضيف مخالفة إلى المشكلة.","سأرفع مستوى الالتزام وأوثق كل شيء.",2,0,-4,2,0],["اطلب مراجعة قانونية من أليخاندرو.","أريد معالجة الملف من الطريق الصحيح.","سأجهز المستندات للمحامي.",2,-500,-3,2,0],["تجاهل التحذير.","لن أغير خطتي الآن.","هذا قد يرفع المخاطر عليك.",-1,0,3,-2,1]]],[22,"الصراع","victor","فيكتور","mercenary","في مرحلة الصراع، يجب وزن أثر كل قرار على السمعة والشرطة والولاء. أحتاج توجيهك بخصوص المرتزقة.",[["راجع شروط العقد والتكلفة والمخاطر.","لا التزام قبل وضوح الشروط.","سأعيد تدقيق البنود.",2,-500,-1,1,2],["أوقف أي تصرف خارج الاتفاق.","كل طرف مسؤول عن التزامه.","سأبلغ المجموعة بالتعليمات.",1,0,1,1,2],["قارن الكلفة بالمنفعة قبل التجديد.","لن ندفع مقابل وعود فارغة.","سأقدم مقارنة بالأرقام.",1,1500,0,1,1]]],[23,"الصراع","cairo","كايرو","garage","في مرحلة الصراع، يجب وزن أثر كل قرار على السمعة والشرطة والولاء. أحتاج توجيهك بخصوص المرآب.",[["افحص المركبات وسجل الأعطال.","لا أريد مفاجآت في التشغيل.","سأرسل قائمة الصيانة.",1,-500,-1,1,1],["رتب الإصلاحات حسب الأولوية.","نصلح الضروري أولًا.","سأوزع العمل حسب الحالة.",1,1000,0,1,1],["لا تستخدم مركبة غير آمنة.","سلامة التشغيل فوق السرعة.","لن تخرج أي مركبة قبل الفحص.",2,-500,-2,2,0]]],[24,"الصراع","anastasia","أناستازيا","range","في مرحلة الصراع، يجب وزن أثر كل قرار على السمعة والشرطة والولاء. أحتاج توجيهك بخصوص الرماية.",[["راجعي قواعد السلامة والتجهيز.","لا أقبل الإهمال في التدريب.","سأراجع الالتزام وأرفع النتيجة.",2,0,-1,1,2],["أريد تقييمًا فنيًا لا استعراضًا.","الانضباط أهم من الكلام.","سأقدم تقييمًا موضوعيًا.",1,0,0,1,2],["أوقفي التدريب عند أي مخالفة سلامة.","لا مكسب يبرر إصابة أحد.","سأوقف النشاط وأوثق المخالفة.",2,-500,-2,2,0]]],[25,"الصراع","zero","زيرو","screens","وصلتني ملاحظة جديدة تخص الهاكر. أريد توجيهك قبل أن أرتب الخطوة التالية.",[["افحص سلامة الأنظمة وسجلات الدخول.","احمِ البيانات ولا تتجاوز القانون.","سأراجع السجلات وأغلق الثغرات المصرح بها.",2,500,-2,1,2],["اعزل الحساب المشبوه واحفظ الأدلة.","لا تحذف شيئًا قد نحتاجه للتحقق.","سأحفظ السجلات وأبلغك.",2,0,-2,1,2],["لا تنفذ أي اختراق أو مراقبة غير مصرح بها.","لن نعرّض الجميع لمشكلة قانونية.","واضح. سألتزم بالفحص الدفاعي.",2,0,-3,2,1]]],[26,"الصراع","valeria","فاليريا","casino","هناك ملف قانوني يحتاج إلى تنسيق بين الضابط والمحامي والمحكمة.",[["دييجو يوثق الوقائع وأليخاندرو يراجعها قانونيًا.","كل شيء يجب أن يمر بإجراء صحيح.","سأحافظ على الفصل بين التحقيق والدفاع.",3,-500,-4,3,1],["اطلب من المحامي مراجعة المستندات فقط.","لا أريد تدخلًا في عمل الشرطة.","سأراجع الملف ضمن حدود دوري.",2,-250,-2,2,0],["اضغط لإنهاء الموضوع بسرعة.","أريد نتيجة فورية.","الضغط قد يضر بالملف ويزيد الشبهة.",-1,0,4,-3,0]]],[27,"الصراع","chef","الشيف","kitchen","في مرحلة الصراع، يجب وزن أثر كل قرار على السمعة والشرطة والولاء. أحتاج توجيهك بخصوص المطبخ.",[["راجع المخزون والهدر اليومي.","الجودة لا تعني الإسراف.","سأوازن بين الجودة والتكلفة.",1,1000,0,1,0],["لا تقدم شيئًا قبل التأكد من سلامته.","سلامة الطعام خط أحمر.","سأراجع التخزين والتحضير.",2,-500,-1,2,0],["حافظ على مستوى الخدمة.","السمعة تبدأ من التفاصيل.","سأتابع الجودة بنفسي.",1,500,0,2,0]]],[28,"الصراع","marco","ماركو","bank","هناك نقطة تحتاج إلى حسم في البنك. أفضّل قرارًا واضحًا يمكن تنفيذه ومراجعته.",[["أريد كشف التدفقات والالتزامات.","كل رقم يجب أن يكون قابلًا للمراجعة.","سأرسل كشفًا منظمًا.",2,1000,-1,1,1],["افصل الحسابات وسجل كل حركة.","الوضوح يحمي المال والسمعة.","سأراجع السجلات وأطابق الأرصدة.",2,500,-1,2,1],["لا تعتمد أي تحويل غير موثق.","أوقف المعاملة حتى التحقق.","سأعلّقها وأرفع تقريرًا.",2,-500,-2,2,0]]],[29,"الصراع","fini","فيني","port","في مرحلة الصراع، يجب وزن أثر كل قرار على السمعة والشرطة والولاء. أحتاج توجيهك بخصوص الميناء.",[["راجع جدول الشحنات والتصاريح.","لا أريد تعطيلًا بسبب ورقة ناقصة.","سأطابق المستندات قبل اعتماد الجدول.",1,1000,-1,1,1],["وثّق كل رسوم وخدمة.","لا رسوم مجهولة في حساباتنا.","سأرسل كشفًا مفصلًا.",2,1500,-1,2,1],["عالج التأخير عبر الإجراءات الرسمية.","لا نزيد المشكلة بتصرف متسرع.","سأتابع مع الجهات المختصة.",1,-500,-2,2,0]]],[30,"الصراع","bruno","برونو","port","قبل إغلاق هذا الجزء من الصراع، أحتاج قرارك بشأن الميناء. يجب أن نراجع النتيجة قبل الانتقال إلى القرار التالي.",[["راجع سلامة المخازن وحركة البضائع.","لا أقبل فقدانًا بسبب الإهمال.","سأراجع الجرد والتسليم.",1,1000,-1,1,1],["أوقف أي شحنة ناقصة المستندات.","لا نغامر بسمعة العمل.","سأعزل المعاملة لحين اكتمالها.",2,-500,-2,2,0],["نظم تسليم البضائع بمواعيد واضحة.","الالتزام يحفظ الدخل.","سأعيد ترتيب جدول التسليم.",1,1500,0,1,1]]],[31,"التوسع","vivian","فيفيان","office","في مرحلة التوسع، تُراجع الموارد والقدرة على تحمل الالتزامات. أحتاج توجيهك بخصوص المكتب والصفقات.",[["راجعي العقود قبل التوقيع.","لا صفقة بلا شروط واضحة.","سأرتب الملفات وأحدد نقاط التفاوض.",2,1500,-1,2,1],["قدمي عرضًا متوازنًا.","نريد مكسبًا يستمر، لا صفقة عابرة.","سأعيد صياغة العرض.",1,1000,0,2,1],["ارفعي تقريرًا عن الالتزامات.","أريد معرفة ما علينا قبل ما لنا.","سأقدم ملخصًا دقيقًا.",2,500,-1,2,0]]],[32,"التوسع","giuseppe","جوزيبي","market","في مرحلة التوسع، تُراجع الموارد والقدرة على تحمل الالتزامات. أحتاج توجيهك بخصوص السوق والإتاوات.",[["راجع حسابات التجار والرسوم المعلنة قانونيًا.","أريد دخلًا واضحًا بلا ابتزاز.","سأوثق الإيرادات وأوقف أي تحصيل غير مشروع.",2,1500,-2,3,1],["استمع لشكاوى أصحاب المحلات.","الاحترام يحفظ السوق.","سأجمع الملاحظات وأرفعها.",2,500,-1,4,0],["أوقف أي رسم غير متفق عليه.","لن أسمح أن يتحول السوق إلى عبء.","سأراجع الحسابات وأصححها.",2,-500,-2,3,0]]],[33,"التوسع","wise","الحكيم","office","في مرحلة التوسع، تُراجع الموارد والقدرة على تحمل الالتزامات. أحتاج توجيهك بخصوص النصائح.",[["لا تجعل الغضب يختار بدلًا منك.","سأسمع النصيحة ثم أقرر.","من يملك نفسه يملك قراره.",2,0,-1,3,1],["الهيبة تُبنى بالعدل والثبات.","لن أخلط الخوف بالاحترام.","هذه بداية زعامة تدوم.",3,0,-1,4,1],["حين يقل الولاء، اسأل عن السبب.","أريد إصلاح الخلل قبل العقاب.","من يسمع مبكرًا يتجنب خسارة كبيرة.",2,0,-1,4,1]]],[34,"التوسع","lawyer","أليخاندرو","court","في مرحلة التوسع، تُراجع الموارد والقدرة على تحمل الالتزامات. أحتاج توجيهك بخصوص المحاماة.",[["راجع الأدلة قبل تقديم المذكرة.","لا نستخدم معلومة غير موثقة.","سأدقق المستندات وأحدد النواقص.",2,-500,-2,2,1],["اطلب تأجيلًا قانونيًا إن كان له سند.","نريد وقتًا كافيًا للدفاع الصحيح.","سأقدم الطلب وفق الأصول.",1,-500,-1,1,0],["لا تتواصل مع الشهود خارج الإطار القانوني.","أي تجاوز قد يضر بالقضية.","سأحافظ على سلامة الإجراءات.",2,0,-3,2,0]]],[35,"التحالفات","volkov","فولكوف","court","هناك نقطة تحتاج إلى حسم في المحكمة. أفضّل قرارًا واضحًا يمكن تنفيذه ومراجعته.",[["أرسل المستندات للمراجعة القضائية.","لا أريد ضغطًا على المحكمة.","سأرفع الملف عبر الإجراء القانوني.",2,-500,-2,2,1],["التزم بالحكم والإجراءات.","القانون ليس أداة للانتقام.","سأضمن احترام القرار.",2,0,-3,3,0],["أريد معرفة أثر القضية على موقفنا.","أعطني تقييمًا قانونيًا واضحًا.","سأوضح المخاطر والخيارات المشروعة.",1,0,-1,1,1]]],[36,"التحالفات","diego","دييجو","police","في مرحلة التحالفات، تُقاس الثقة بوضوح الشروط والالتزام. أحتاج توجيهك بخصوص ضابط الشرطة.",[["أراجع السجل وأطلب الوقائع المؤكدة.","لن أتحرك قبل اكتمال الصورة.","هذا يحمي القرار من الخطأ.",2,0,-2,1,1],["أريد تقريرًا رسميًا عن مستوى الاشتباه.","أرسل التقرير عبر القنوات القانونية.","سأرفع لك ما ثبت فقط.",1,0,-1,1,1],["لا تصعّد الموقف بلا سبب.","أبقِ التعامل مهنيًا وهادئًا.","سأمنع التصعيد غير الضروري.",1,0,-2,2,0]]],[37,"التحالفات","marco","ماركو","bank","تجار السوق يسألون عن الرسوم، وجوزيبي يحتاج قرارًا واضحًا حتى لا يتراجع النشاط.",[["وثّق الرسوم المعلنة وأوقف أي تحصيل غير مشروع.","الدخل المستقر يأتي من سوق يثق بنا.","سأراجع الحسابات وأعلن الأرقام بوضوح.",3,1500,-2,4,1],["خفف العبء عن أصحاب المحلات.","الاستقرار أهم من مكسب سريع.","سأراجع الرسوم وأقترح تخفيفًا.",2,-500,-1,4,0],["ارفع التحصيل دون مراجعة.","أريد دخلًا أكبر الآن.","هذا قد يضر السوق ويرفع الشكاوى.",-1,1000,3,-4,1]]],[38,"التحالفات","giuseppe","جوزيبي","market","في مرحلة التحالفات، تُقاس الثقة بوضوح الشروط والالتزام. أحتاج توجيهك بخصوص السوق والإتاوات.",[["راجع حسابات التجار والرسوم المعلنة قانونيًا.","أريد دخلًا واضحًا بلا ابتزاز.","سأوثق الإيرادات وأوقف أي تحصيل غير مشروع.",2,1500,-2,3,1],["استمع لشكاوى أصحاب المحلات.","الاحترام يحفظ السوق.","سأجمع الملاحظات وأرفعها.",2,500,-1,4,0],["أوقف أي رسم غير متفق عليه.","لن أسمح أن يتحول السوق إلى عبء.","سأراجع الحسابات وأصححها.",2,-500,-2,3,0]]],[39,"التحالفات","vivian","فيفيان","office","في مرحلة التحالفات، تُقاس الثقة بوضوح الشروط والالتزام. أحتاج توجيهك بخصوص المكتب والصفقات.",[["راجعي العقود قبل التوقيع.","لا صفقة بلا شروط واضحة.","سأرتب الملفات وأحدد نقاط التفاوض.",2,1500,-1,2,1],["قدمي عرضًا متوازنًا.","نريد مكسبًا يستمر، لا صفقة عابرة.","سأعيد صياغة العرض.",1,1000,0,2,1],["ارفعي تقريرًا عن الالتزامات.","أريد معرفة ما علينا قبل ما لنا.","سأقدم ملخصًا دقيقًا.",2,500,-1,2,0]]],[40,"التحالفات","victor","فيكتور","mercenary","قبل إغلاق هذا الجزء من التحالفات، أحتاج قرارك بشأن المرتزقة. يجب أن نراجع النتيجة قبل الانتقال إلى القرار التالي.",[["راجع شروط العقد والتكلفة والمخاطر.","لا التزام قبل وضوح الشروط.","سأعيد تدقيق البنود.",2,-500,-1,1,2],["أوقف أي تصرف خارج الاتفاق.","كل طرف مسؤول عن التزامه.","سأبلغ المجموعة بالتعليمات.",1,0,1,1,2],["قارن الكلفة بالمنفعة قبل التجديد.","لن ندفع مقابل وعود فارغة.","سأقدم مقارنة بالأرقام.",1,1500,0,1,1]]],[41,"التحالفات","roco","روكو","bikers","في مرحلة التحالفات، تُقاس الثقة بوضوح الشروط والالتزام. أحتاج توجيهك بخصوص الدراجين.",[["أريد انضباطًا والتزامًا بالقواعد.","القوة لا تعني الفوضى.","سأوضح التعليمات للجميع.",2,0,1,3,2],["حلّ الخلاف بالكلام أولًا.","لا أريد أن يتحول الاحتكاك إلى أزمة.","سأجمع الأطراف وأهدئ الموقف.",2,0,-1,3,1],["راجع جاهزية المجموعة دون استعراض.","نحتاج إلى تنظيم لا إلى ضجيج.","سأقدم لك تقييمًا واقعيًا.",1,0,0,1,2]]],[42,"التحالفات","fini","فيني","port","هناك نقطة تحتاج إلى حسم في الميناء. أفضّل قرارًا واضحًا يمكن تنفيذه ومراجعته.",[["راجع جدول الشحنات والتصاريح.","لا أريد تعطيلًا بسبب ورقة ناقصة.","سأطابق المستندات قبل اعتماد الجدول.",1,1000,-1,1,1],["وثّق كل رسوم وخدمة.","لا رسوم مجهولة في حساباتنا.","سأرسل كشفًا مفصلًا.",2,1500,-1,2,1],["عالج التأخير عبر الإجراءات الرسمية.","لا نزيد المشكلة بتصرف متسرع.","سأتابع مع الجهات المختصة.",1,-500,-2,2,0]]],[43,"التحالفات","bruno","برونو","port","في مرحلة التحالفات، تُقاس الثقة بوضوح الشروط والالتزام. أحتاج توجيهك بخصوص الميناء.",[["راجع سلامة المخازن وحركة البضائع.","لا أقبل فقدانًا بسبب الإهمال.","سأراجع الجرد والتسليم.",1,1000,-1,1,1],["أوقف أي شحنة ناقصة المستندات.","لا نغامر بسمعة العمل.","سأعزل المعاملة لحين اكتمالها.",2,-500,-2,2,0],["نظم تسليم البضائع بمواعيد واضحة.","الالتزام يحفظ الدخل.","سأعيد ترتيب جدول التسليم.",1,1500,0,1,1]]],[44,"التحالفات","cairo","كايرو","garage","في مرحلة التحالفات، تُقاس الثقة بوضوح الشروط والالتزام. أحتاج توجيهك بخصوص المرآب.",[["افحص المركبات وسجل الأعطال.","لا أريد مفاجآت في التشغيل.","سأرسل قائمة الصيانة.",1,-500,-1,1,1],["رتب الإصلاحات حسب الأولوية.","نصلح الضروري أولًا.","سأوزع العمل حسب الحالة.",1,1000,0,1,1],["لا تستخدم مركبة غير آمنة.","سلامة التشغيل فوق السرعة.","لن تخرج أي مركبة قبل الفحص.",2,-500,-2,2,0]]],[45,"التحالفات","valeria","فاليريا","casino","وصلتني ملاحظة جديدة تخص الكازينو. أريد توجيهك قبل أن أرتب الخطوة التالية.",[["راجعي الإيرادات والالتزام بالحدود.","أريد حسابات واضحة بلا تجاوز.","سأقدم كشف الإيرادات والمصروفات.",1,1500,0,1,1],["أوقفي أي معاملة غير موثقة.","سمعة المكان أهم من مكسب سريع.","سأراجع المعاملات وأوثقها.",2,-500,-2,2,0],["نظمي الخدمة وراقبي رضا الزبائن.","الانضباط يحافظ على العمل.","سأعيد تنظيم المناوبات.",1,1000,0,2,0]]],[46,"حرب النفوذ","zero","زيرو","screens","في حرب النفوذ، تتضاعف أهمية ضبط المخاطر وحماية السمعة. أحتاج توجيهك بخصوص الهاكر.",[["افحص سلامة الأنظمة وسجلات الدخول.","احمِ البيانات ولا تتجاوز القانون.","سأراجع السجلات وأغلق الثغرات المصرح بها.",2,500,-2,1,2],["اعزل الحساب المشبوه واحفظ الأدلة.","لا تحذف شيئًا قد نحتاجه للتحقق.","سأحفظ السجلات وأبلغك.",2,0,-2,1,2],["لا تنفذ أي اختراق أو مراقبة غير مصرح بها.","لن نعرّض الجميع لمشكلة قانونية.","واضح. سألتزم بالفحص الدفاعي.",2,0,-3,2,1]]],[47,"حرب النفوذ","anastasia","أناستازيا","range","الهيبة مرتفعة، وبعض المقربين يختبرون إن كنت ستستمع أم ستفرض رأيك فقط.",[["أسمع الاعتراض قبل القرار.","الهيبة لا تعفيني من العدل.","هذا يثبت أن قوتك لا تمنعك من الإنصاف.",3,0,-1,3,1],["أطلب تقريرًا مختصرًا ثم أقرر.","أريد الحقائق لا المجاملات.","سأرفع لك الوقائع دون تحيز.",2,0,0,1,1],["لا أسمح بأي نقاش.","نفوذى لا يُختبر.","قد تكسب صمتهم وتخسر ولاءهم.",-1,0,2,-3,1]]],[48,"حرب النفوذ","clara","كلارا","hospital","في حرب النفوذ، تتضاعف أهمية ضبط المخاطر وحماية السمعة. أحتاج توجيهك بخصوص المستشفى.",[["راجعي حالة المريض والملف الطبي أولًا.","سلامة الناس ليست مجالًا للمساومة.","سأراجع الملف وأبلغك بما تسمح به الإجراءات.",2,500,-1,2,0],["وفّري الاحتياجات الطبية الضرورية.","لن نؤخر الرعاية بسبب الحسابات.","سأرتب الأولويات الطبية.",1,-500,-1,3,0],["أريد تقريرًا واضحًا عن المصروفات.","نحافظ على الخدمة ونوقف الهدر.","سأقدم كشفًا مفصلًا.",1,1000,0,1,0]]],[49,"حرب النفوذ","sofia","صوفيا","hospital","هناك نقطة تحتاج إلى حسم في المستشفى. أفضّل قرارًا واضحًا يمكن تنفيذه ومراجعته.",[["تأكدي من مواعيد العلاج والمتابعة.","لا أريد أن يسقط أحد من الحسابات.","سأتابع الحالات وأبلغك بالتطورات.",2,-500,-1,3,0],["عالجي الشكوى وفق النظام.","اسمعي المريض قبل الحكم.","سأوثق الشكوى وأتابع حلها.",2,0,-1,3,0],["نظمي العمل بين الأقسام.","الارتباك يضر المرضى والسمعة.","سأعيد ترتيب جدول العمل.",1,500,0,2,0]]],[50,"حرب النفوذ","chef","الشيف","kitchen","قبل إغلاق هذا الجزء من حرب النفوذ، أحتاج قرارك بشأن المطبخ. يجب أن نراجع النتيجة قبل الانتقال إلى القرار التالي.",[["راجع المخزون والهدر اليومي.","الجودة لا تعني الإسراف.","سأوازن بين الجودة والتكلفة.",1,1000,0,1,0],["لا تقدم شيئًا قبل التأكد من سلامته.","سلامة الطعام خط أحمر.","سأراجع التخزين والتحضير.",2,-500,-1,2,0],["حافظ على مستوى الخدمة.","السمعة تبدأ من التفاصيل.","سأتابع الجودة بنفسي.",1,500,0,2,0]]],[51,"حرب النفوذ","lawyer","أليخاندرو","court","في حرب النفوذ، تتضاعف أهمية ضبط المخاطر وحماية السمعة. أحتاج توجيهك بخصوص المحاماة.",[["راجع الأدلة قبل تقديم المذكرة.","لا نستخدم معلومة غير موثقة.","سأدقق المستندات وأحدد النواقص.",2,-500,-2,2,1],["اطلب تأجيلًا قانونيًا إن كان له سند.","نريد وقتًا كافيًا للدفاع الصحيح.","سأقدم الطلب وفق الأصول.",1,-500,-1,1,0],["لا تتواصل مع الشهود خارج الإطار القانوني.","أي تجاوز قد يضر بالقضية.","سأحافظ على سلامة الإجراءات.",2,0,-3,2,0]]],[52,"حرب النفوذ","volkov","فولكوف","court","في حرب النفوذ، تتضاعف أهمية ضبط المخاطر وحماية السمعة. أحتاج توجيهك بخصوص المحكمة.",[["أرسل المستندات للمراجعة القضائية.","لا أريد ضغطًا على المحكمة.","سأرفع الملف عبر الإجراء القانوني.",2,-500,-2,2,1],["التزم بالحكم والإجراءات.","القانون ليس أداة للانتقام.","سأضمن احترام القرار.",2,0,-3,3,0],["أريد معرفة أثر القضية على موقفنا.","أعطني تقييمًا قانونيًا واضحًا.","سأوضح المخاطر والخيارات المشروعة.",1,0,-1,1,1]]],[53,"حرب النفوذ","diego","دييجو","police","هيبتك منخفضة، والناس تنتظر قرارًا يعيد الثقة بدل أن يزيد الخوف.",[["أصلح الخطأ وأعلن ما سيتغير.","سأستعيد الاحترام بالعمل.","هذه خطوة تعيد الثقة تدريجيًا.",3,-500,-2,5,1],["استمع إلى ممثلي العائلة والسوق.","أريد أن أفهم أين فقدنا ثقتهم.","سأجمع الملاحظات وأرفعها.",2,0,-1,4,0],["شدد العقوبات على الجميع.","سأفرض النظام مهما كان الثمن.","التشدد الآن قد يسرّع فقدان الولاء.",-1,0,2,-4,1]]],[54,"حرب النفوذ","wise","الحكيم","office","في حرب النفوذ، تتضاعف أهمية ضبط المخاطر وحماية السمعة. أحتاج توجيهك بخصوص النصائح.",[["لا تجعل الغضب يختار بدلًا منك.","سأسمع النصيحة ثم أقرر.","من يملك نفسه يملك قراره.",2,0,-1,3,1],["الهيبة تُبنى بالعدل والثبات.","لن أخلط الخوف بالاحترام.","هذه بداية زعامة تدوم.",3,0,-1,4,1],["حين يقل الولاء، اسأل عن السبب.","أريد إصلاح الخلل قبل العقاب.","من يسمع مبكرًا يتجنب خسارة كبيرة.",2,0,-1,4,1]]],[55,"حرب النفوذ","vivian","فيفيان","office","وصلتني ملاحظة جديدة تخص المكتب والصفقات. أريد توجيهك قبل أن أرتب الخطوة التالية.",[["راجعي العقود قبل التوقيع.","لا صفقة بلا شروط واضحة.","سأرتب الملفات وأحدد نقاط التفاوض.",2,1500,-1,2,1],["قدمي عرضًا متوازنًا.","نريد مكسبًا يستمر، لا صفقة عابرة.","سأعيد صياغة العرض.",1,1000,0,2,1],["ارفعي تقريرًا عن الالتزامات.","أريد معرفة ما علينا قبل ما لنا.","سأقدم ملخصًا دقيقًا.",2,500,-1,2,0]]],[56,"العرش","giuseppe","جوزيبي","market","هناك نقطة تحتاج إلى حسم في السوق والإتاوات. أفضّل قرارًا واضحًا يمكن تنفيذه ومراجعته.",[["راجع حسابات التجار والرسوم المعلنة قانونيًا.","أريد دخلًا واضحًا بلا ابتزاز.","سأوثق الإيرادات وأوقف أي تحصيل غير مشروع.",2,1500,-2,3,1],["استمع لشكاوى أصحاب المحلات.","الاحترام يحفظ السوق.","سأجمع الملاحظات وأرفعها.",2,500,-1,4,0],["أوقف أي رسم غير متفق عليه.","لن أسمح أن يتحول السوق إلى عبء.","سأراجع الحسابات وأصححها.",2,-500,-2,3,0]]],[57,"العرش","marco","ماركو","bank","في فصل العرش، تختبر القرارات توازن الهيبة والولاء والاستقرار. أحتاج توجيهك بخصوص البنك.",[["أريد كشف التدفقات والالتزامات.","كل رقم يجب أن يكون قابلًا للمراجعة.","سأرسل كشفًا منظمًا.",2,1000,-1,1,1],["افصل الحسابات وسجل كل حركة.","الوضوح يحمي المال والسمعة.","سأراجع السجلات وأطابق الأرصدة.",2,500,-1,2,1],["لا تعتمد أي تحويل غير موثق.","أوقف المعاملة حتى التحقق.","سأعلّقها وأرفع تقريرًا.",2,-500,-2,2,0]]],[58,"العرش","victor","فيكتور","mercenary","ظهر خلاف في الولاء عند اقتراب العرش. المطلوب حسمه دون اختلاق اتهامات.",[["تحقق من الأدلة واستمع للطرفين.","لا خيانة بلا دليل.","سأوثق الوقائع وأعرضها عليك.",3,0,-2,4,1],["امنح فرصة أخيرة مع شروط واضحة.","الثقة تُختبر بالالتزام.","سأوضح الشروط والنتائج.",2,0,-1,2,1],["عاقب الجميع بسبب الشك.","لن أسمح بأي احتمال للتمرد.","هذا قد يدفع المخلصين بعيدًا.",-1,0,2,-5,1]]],[59,"العرش","roco","روكو","bikers","في فصل العرش، تختبر القرارات توازن الهيبة والولاء والاستقرار. أحتاج توجيهك بخصوص الدراجين.",[["أريد انضباطًا والتزامًا بالقواعد.","القوة لا تعني الفوضى.","سأوضح التعليمات للجميع.",2,0,1,3,2],["حلّ الخلاف بالكلام أولًا.","لا أريد أن يتحول الاحتكاك إلى أزمة.","سأجمع الأطراف وأهدئ الموقف.",2,0,-1,3,1],["راجع جاهزية المجموعة دون استعراض.","نحتاج إلى تنظيم لا إلى ضجيج.","سأقدم لك تقييمًا واقعيًا.",1,0,0,1,2]]],[60,"العرش","wise","الحكيم","office","قبل إغلاق هذا الجزء من العرش، أحتاج قرارك بشأن النصائح. يجب أن نراجع النتيجة قبل الانتقال إلى القرار التالي.",[["لا تجعل الغضب يختار بدلًا منك.","سأسمع النصيحة ثم أقرر.","من يملك نفسه يملك قراره.",2,0,-1,3,1],["الهيبة تُبنى بالعدل والثبات.","لن أخلط الخوف بالاحترام.","هذه بداية زعامة تدوم.",3,0,-1,4,1],["حين يقل الولاء، اسأل عن السبب.","أريد إصلاح الخلل قبل العقاب.","من يسمع مبكرًا يتجنب خسارة كبيرة.",2,0,-1,4,1]]]];

// v3.14 ملف موسع فعلي: 60 حوار مستوى/180 اختيارًا فريدًا + 7 فروع شرطية/21 اختيارًا (لا ريناتا، ليس 420)
const EXPANDED_LEVEL_DIALOGUES = [[1,"العودة","wise","الحكيم","office","الحكيم: «في فصل العودة، وصلنا إلى ترتيب العودة واستعادة الهدوء. يركز على التروي والعدل وقراءة أثر القرار قبل تنفيذه. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 1، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف ترتيب العودة واستعادة الهدوء، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 1]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 1. (متابعة المستوى 1)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل النصائح قبل إغلاق الملف. — تقرير المستوى 1.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في ترتيب العودة واستعادة الهدوء، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 1]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 1. (متابعة المستوى 1)","سأتابع التنفيذ وأرسل نتيجة ترتيب العودة واستعادة الهدوء في الموعد المتفق عليه. — تقرير المستوى 1.",2,500,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في ترتيب العودة واستعادة الهدوء، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 1]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 1. (متابعة المستوى 1)","سأحدد سبب التعليق وأقدم بديلًا يحفظ النصائح دون تجاوز الصلاحيات. — تقرير المستوى 1.",1,0,-1,2,1]]],[2,"العودة","vivian","فيفيان","office","فيفيان: «في فصل العودة، وصلنا إلى مراجعة العقود والالتزامات المكتبية. تراجع العقود والتكاليف والصلاحيات ومواعيد الالتزام. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 2، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة العقود والالتزامات المكتبية، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 2]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 2. (متابعة المستوى 2)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المكتب والصفقات قبل إغلاق الملف. — تقرير المستوى 2.",4,1500,-1,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة العقود والالتزامات المكتبية، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 2]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 2. (متابعة المستوى 2)","سأتابع التنفيذ وأرسل نتيجة مراجعة العقود والالتزامات المكتبية في الموعد المتفق عليه. — تقرير المستوى 2.",1,1000,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة العقود والالتزامات المكتبية، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 2]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 2. (متابعة المستوى 2)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المكتب والصفقات دون تجاوز الصلاحيات. — تقرير المستوى 2.",1,500,-1,2,1]]],[3,"العودة","cairo","كايرو","garage","كايرو: «في فصل العودة، وصلنا إلى فحص المرآب وجدول الصيانة. يتابع الصيانة وسلامة المركبات وسجلات التسليم. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 3، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف فحص المرآب وجدول الصيانة، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 3]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 3. (متابعة المستوى 3)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المرآب قبل إغلاق الملف. — تقرير المستوى 3.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في فحص المرآب وجدول الصيانة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 3]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 3. (متابعة المستوى 3)","سأتابع التنفيذ وأرسل نتيجة فحص المرآب وجدول الصيانة في الموعد المتفق عليه. — تقرير المستوى 3.",2,0,0,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في فحص المرآب وجدول الصيانة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 3]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 3. (متابعة المستوى 3)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المرآب دون تجاوز الصلاحيات. — تقرير المستوى 3.",1,-500,-1,2,0]]],[4,"العودة","clara","كلارا","hospital","كلارا: «في فصل العودة، وصلنا إلى تنظيم الخدمة الطبية وشكاوى المستشفى. تحمي خصوصية المرضى وتراجع الشكاوى والأولويات الطبية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 4، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تنظيم الخدمة الطبية وشكاوى المستشفى، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 4]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 4. (متابعة المستوى 4)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المستشفى قبل إغلاق الملف. — تقرير المستوى 4.",3,1000,-2,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تنظيم الخدمة الطبية وشكاوى المستشفى، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 4]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 4. (متابعة المستوى 4)","سأتابع التنفيذ وأرسل نتيجة تنظيم الخدمة الطبية وشكاوى المستشفى في الموعد المتفق عليه. — تقرير المستوى 4.",1,500,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تنظيم الخدمة الطبية وشكاوى المستشفى، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 4]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 4. (متابعة المستوى 4)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المستشفى دون تجاوز الصلاحيات. — تقرير المستوى 4.",1,0,-1,0,1]]],[5,"العودة","diego","دييجو","police","دييجو: «في فصل العودة، وصلنا إلى تقييم موقف الشرطة وحدود التواصل الرسمي. يلتزم بالإجراءات الرسمية وتوثيق الطلبات وتجنب التصعيد.» دون أدريان: «دون أدريان يطلب أن يبقى التعامل مع ملف الشرطة منضبطًا، وأن تمر كل إجابة عبر القنوات الرسمية.» هذا هو ملف المستوى 5، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تقييم موقف الشرطة وحدود التواصل الرسمي، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 5]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 5. (متابعة المستوى 5)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل ضابط الشرطة قبل إغلاق الملف. — تقرير المستوى 5.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تقييم موقف الشرطة وحدود التواصل الرسمي، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 5]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 5. دون أدريان يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 5)","سأتابع التنفيذ وأرسل نتيجة تقييم موقف الشرطة وحدود التواصل الرسمي في الموعد المتفق عليه. وسأرفق إفادة دون أدريان دون تغيير مضمونها. — تقرير المستوى 5.",2,1000,-1,2,1],["«أوقف أي تواصل غير رسمي، واطلب أن تمر المراجعة عبر الإجراء القانوني الموثق.» [ملف المستوى 5]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 5. (متابعة المستوى 5)","سأحدد سبب التعليق وأقدم بديلًا يحفظ ضابط الشرطة دون تجاوز الصلاحيات. — تقرير المستوى 5.",-1,500,2,2,1]]],[6,"العودة","roco","روكو","bikers","روكو: «في فصل العودة، وصلنا إلى تنسيق تحركات الدراجين والانضباط. يضبط الانضباط والالتزام وحدود المسؤولية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 6، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تنسيق تحركات الدراجين والانضباط، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 6]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 6. (متابعة المستوى 6)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الدراجين قبل إغلاق الملف. — تقرير المستوى 6.",2,500,-1,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تنسيق تحركات الدراجين والانضباط، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 6]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 6. (متابعة المستوى 6)","سأتابع التنفيذ وأرسل نتيجة تنسيق تحركات الدراجين والانضباط في الموعد المتفق عليه. — تقرير المستوى 6.",1,0,0,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تنسيق تحركات الدراجين والانضباط، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 6]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 6. (متابعة المستوى 6)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الدراجين دون تجاوز الصلاحيات. — تقرير المستوى 6.",1,-500,-1,2,0]]],[7,"العودة","chef","الشيف","kitchen","الشيف: «في فصل العودة، وصلنا إلى ضبط المطبخ والمخزون ومواعيد التوريد. يراجع الجودة والمخزون والفواتير ومواعيد التوريد. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 7، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف ضبط المطبخ والمخزون ومواعيد التوريد، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 7]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 7. (متابعة المستوى 7)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المطبخ قبل إغلاق الملف. — تقرير المستوى 7.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في ضبط المطبخ والمخزون ومواعيد التوريد، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 7]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 7. (متابعة المستوى 7)","سأتابع التنفيذ وأرسل نتيجة ضبط المطبخ والمخزون ومواعيد التوريد في الموعد المتفق عليه. — تقرير المستوى 7.",2,500,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في ضبط المطبخ والمخزون ومواعيد التوريد، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 7]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 7. (متابعة المستوى 7)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المطبخ دون تجاوز الصلاحيات. — تقرير المستوى 7.",1,0,-1,2,1]]],[8,"العودة","marco","ماركو","bank","ماركو: «في فصل العودة، وصلنا إلى مطابقة الحسابات وحركة البنك. يطابق الحسابات والتحويلات والضمانات. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 8، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مطابقة الحسابات وحركة البنك، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 8]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 8. (متابعة المستوى 8)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل البنك قبل إغلاق الملف. — تقرير المستوى 8.",4,1500,-2,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مطابقة الحسابات وحركة البنك، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 8]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 8. (متابعة المستوى 8)","سأتابع التنفيذ وأرسل نتيجة مطابقة الحسابات وحركة البنك في الموعد المتفق عليه. — تقرير المستوى 8.",1,1000,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مطابقة الحسابات وحركة البنك، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 8]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 8. (متابعة المستوى 8)","سأحدد سبب التعليق وأقدم بديلًا يحفظ البنك دون تجاوز الصلاحيات. — تقرير المستوى 8.",1,500,-1,0,1]]],[9,"العودة","sofia","صوفيا","hospital","صوفيا: «في فصل العودة، وصلنا إلى متابعة الحالات الطبية وسجلات الخدمة. تنظم المتابعة الطبية وتوثيق الشكاوى. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 9، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف متابعة الحالات الطبية وسجلات الخدمة، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 9]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 9. (متابعة المستوى 9)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المستشفى قبل إغلاق الملف. — تقرير المستوى 9.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في متابعة الحالات الطبية وسجلات الخدمة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 9]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 9. (متابعة المستوى 9)","سأتابع التنفيذ وأرسل نتيجة متابعة الحالات الطبية وسجلات الخدمة في الموعد المتفق عليه. — تقرير المستوى 9.",2,0,0,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في متابعة الحالات الطبية وسجلات الخدمة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 9]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 9. (متابعة المستوى 9)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المستشفى دون تجاوز الصلاحيات. — تقرير المستوى 9.",1,-500,-1,2,0]]],[10,"العودة","victor","فيكتور","mercenary","فيكتور: «في فصل العودة، وصلنا إلى تقييم الحماية والانضباط داخل المجموعة. يراجع شروط الحماية والانضباط وحدود التكليف.» دون سيلفانو: «دون سيلفانو يريد معرفة حدود اتفاق الحماية قبل أن يعلن موقفه.» هذا هو ملف المستوى 10، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تقييم الحماية والانضباط داخل المجموعة، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 10]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 10. (متابعة المستوى 10)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المرتزقة قبل إغلاق الملف. — تقرير المستوى 10.",3,1000,-1,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تقييم الحماية والانضباط داخل المجموعة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 10]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 10. دون سيلفانو يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 10)","سأتابع التنفيذ وأرسل نتيجة تقييم الحماية والانضباط داخل المجموعة في الموعد المتفق عليه. وسأرفق إفادة دون سيلفانو دون تغيير مضمونها. — تقرير المستوى 10.",1,500,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تقييم الحماية والانضباط داخل المجموعة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 10]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 10. (متابعة المستوى 10)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المرتزقة دون تجاوز الصلاحيات. — تقرير المستوى 10.",-1,0,1,2,1]]],[11,"السيطرة","giuseppe","جوزيبي","market","جوزيبي: «في فصل السيطرة، وصلنا إلى مراجعة السوق والرسوم المعلنة. يراجع الرسوم المعلنة ويمنع التحصيل غير الموثق. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 11، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«انشر كشفًا معلنًا للرسوم والإيرادات واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة السوق والرسوم المعلنة، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 11]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 11. (متابعة المستوى 11)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل السوق والإتاوات قبل إغلاق الملف. — تقرير المستوى 11.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة السوق والرسوم المعلنة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 11]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 11. (متابعة المستوى 11)","سأتابع التنفيذ وأرسل نتيجة مراجعة السوق والرسوم المعلنة في الموعد المتفق عليه. — تقرير المستوى 11.",2,1000,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة السوق والرسوم المعلنة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 11]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 11. (متابعة المستوى 11)","سأحدد سبب التعليق وأقدم بديلًا يحفظ السوق والإتاوات دون تجاوز الصلاحيات. — تقرير المستوى 11.",1,500,-1,2,1]]],[12,"السيطرة","fini","فيني","port","فيني: «في فصل السيطرة، وصلنا إلى تنظيم الشحنات والتصاريح في الميناء. يراجع الشحنات والتصاريح ومواعيد التسليم. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 12، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تنظيم الشحنات والتصاريح في الميناء، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 12]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 12. (متابعة المستوى 12)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الميناء قبل إغلاق الملف. — تقرير المستوى 12.",2,500,-2,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تنظيم الشحنات والتصاريح في الميناء، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 12]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 12. (متابعة المستوى 12)","سأتابع التنفيذ وأرسل نتيجة تنظيم الشحنات والتصاريح في الميناء في الموعد المتفق عليه. — تقرير المستوى 12.",1,0,0,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تنظيم الشحنات والتصاريح في الميناء، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 12]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 12. (متابعة المستوى 12)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الميناء دون تجاوز الصلاحيات. — تقرير المستوى 12.",1,-500,-1,0,0]]],[13,"السيطرة","bruno","برونو","port","برونو: «في فصل السيطرة، وصلنا إلى مراجعة حركة الميناء والتزامات العاملين. ينظم الورديات ومسؤوليات التشغيل. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 13، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة حركة الميناء والتزامات العاملين، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 13]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 13. (متابعة المستوى 13)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الميناء قبل إغلاق الملف. — تقرير المستوى 13.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة حركة الميناء والتزامات العاملين، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 13]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 13. (متابعة المستوى 13)","سأتابع التنفيذ وأرسل نتيجة مراجعة حركة الميناء والتزامات العاملين في الموعد المتفق عليه. — تقرير المستوى 13.",2,500,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة حركة الميناء والتزامات العاملين، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 13]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 13. (متابعة المستوى 13)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الميناء دون تجاوز الصلاحيات. — تقرير المستوى 13.",1,0,-1,2,1]]],[14,"السيطرة","anastasia","أناستازيا","range","أناستازيا: «في فصل السيطرة، وصلنا إلى مراجعة التدريب والسلامة في ميدان الرماية. تراجع التدريب والسلامة والجاهزية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 14، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة التدريب والسلامة في ميدان الرماية، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 14]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 14. (متابعة المستوى 14)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الرماية قبل إغلاق الملف. — تقرير المستوى 14.",4,1500,-1,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة التدريب والسلامة في ميدان الرماية، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 14]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 14. (متابعة المستوى 14)","سأتابع التنفيذ وأرسل نتيجة مراجعة التدريب والسلامة في ميدان الرماية في الموعد المتفق عليه. — تقرير المستوى 14.",1,1000,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة التدريب والسلامة في ميدان الرماية، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 14]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 14. (متابعة المستوى 14)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الرماية دون تجاوز الصلاحيات. — تقرير المستوى 14.",1,500,-1,2,1]]],[15,"السيطرة","zero","زيرو","screens","زيرو: «في فصل السيطرة، وصلنا إلى حماية السجلات الرقمية والتحقق من الوصول. يحمي السجلات الرقمية ويتحقق من الصلاحيات. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 15، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف حماية السجلات الرقمية والتحقق من الوصول، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 15]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 15. (متابعة المستوى 15)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الهاكر قبل إغلاق الملف. — تقرير المستوى 15.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في حماية السجلات الرقمية والتحقق من الوصول، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 15]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 15. (متابعة المستوى 15)","سأتابع التنفيذ وأرسل نتيجة حماية السجلات الرقمية والتحقق من الوصول في الموعد المتفق عليه. — تقرير المستوى 15.",2,0,0,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في حماية السجلات الرقمية والتحقق من الوصول، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 15]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 15. (متابعة المستوى 15)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الهاكر دون تجاوز الصلاحيات. — تقرير المستوى 15.",-1,-500,1,2,0]]],[16,"السيطرة","lawyer","أليخاندرو","court","أليخاندرو: «في فصل السيطرة، وصلنا إلى مراجعة الملف القانوني مع المحامي. يراجع المستندات والحقوق والإجراءات القانونية.» المدام ريناتا: «المدام ريناتا تطلب أن تُراجع المراسلات والوعود حتى لا يتحول الخلاف إلى شائعة.» هذا هو ملف المستوى 16، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«أرسل الملف إلى أليخاندرو لمراجعته، ثم اربط الرد بمحضر فولكوف والمستندات الرسمية.» [ملف المستوى 16]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 16. (متابعة المستوى 16)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المحاماة قبل إغلاق الملف. — تقرير المستوى 16.",3,1000,-2,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة الملف القانوني مع المحامي، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 16]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 16. المدام ريناتا يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 16)","سأتابع التنفيذ وأرسل نتيجة مراجعة الملف القانوني مع المحامي في الموعد المتفق عليه. وسأرفق إفادة المدام ريناتا دون تغيير مضمونها. — تقرير المستوى 16.",1,500,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة الملف القانوني مع المحامي، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 16]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 16. (متابعة المستوى 16)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المحاماة دون تجاوز الصلاحيات. — تقرير المستوى 16.",1,0,-1,0,1]]],[17,"السيطرة","volkov","فولكوف","court","فولكوف: «في فصل السيطرة، وصلنا إلى تثبيت المستندات والإجراءات أمام المحكمة. يتابع سلامة الإجراءات وتسلسل المستندات.» دون أدريان: «دون أدريان يشدد على أن المحكمة لا تتعامل إلا مع مستندات واضحة ومكتملة.» هذا هو ملف المستوى 17، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«أرسل الملف إلى أليخاندرو لمراجعته، ثم اربط الرد بمحضر فولكوف والمستندات الرسمية.» [ملف المستوى 17]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 17. (متابعة المستوى 17)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المحكمة قبل إغلاق الملف. — تقرير المستوى 17.",3,1500,-2,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تثبيت المستندات والإجراءات أمام المحكمة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 17]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 17. دون أدريان يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 17)","سأتابع التنفيذ وأرسل نتيجة تثبيت المستندات والإجراءات أمام المحكمة في الموعد المتفق عليه. وسأرفق إفادة دون أدريان دون تغيير مضمونها. — تقرير المستوى 17.",2,1000,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تثبيت المستندات والإجراءات أمام المحكمة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 17]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 17. (متابعة المستوى 17)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المحكمة دون تجاوز الصلاحيات. — تقرير المستوى 17.",1,500,-1,2,1]]],[18,"السيطرة","diego","دييجو","police","دييجو: «في فصل السيطرة، وصلنا إلى خفض التوتر مع الشرطة عبر المسار الرسمي. يلتزم بالإجراءات الرسمية وتوثيق الطلبات وتجنب التصعيد.» دون سيلفانو: «دون سيلفانو يراقب طريقة التعامل مع الشرطة وينتظر ردًا لا يفتح نزاعًا جديدًا.» هذا هو ملف المستوى 18، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف خفض التوتر مع الشرطة عبر المسار الرسمي، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 18]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 18. (متابعة المستوى 18)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل ضابط الشرطة قبل إغلاق الملف. — تقرير المستوى 18.",2,500,-1,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في خفض التوتر مع الشرطة عبر المسار الرسمي، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 18]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 18. دون سيلفانو يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 18)","سأتابع التنفيذ وأرسل نتيجة خفض التوتر مع الشرطة عبر المسار الرسمي في الموعد المتفق عليه. وسأرفق إفادة دون سيلفانو دون تغيير مضمونها. — تقرير المستوى 18.",1,0,0,3,1],["«أوقف أي تواصل غير رسمي، واطلب أن تمر المراجعة عبر الإجراء القانوني الموثق.» [ملف المستوى 18]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 18. (متابعة المستوى 18)","سأحدد سبب التعليق وأقدم بديلًا يحفظ ضابط الشرطة دون تجاوز الصلاحيات. — تقرير المستوى 18.",-1,-500,2,2,0]]],[19,"السيطرة","clara","كلارا","hospital","كلارا: «في فصل السيطرة، وصلنا إلى معالجة شكوى المستشفى وحماية خصوصية المرضى. تحمي خصوصية المرضى وتراجع الشكاوى والأولويات الطبية.» المدام ريناتا: «المدام ريناتا تنقل اعتراضًا من عائلة مريض وتطلب ردًا يحفظ الكرامة والخصوصية.» هذا هو ملف المستوى 19، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف معالجة شكوى المستشفى وحماية خصوصية المرضى، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 19]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 19. (متابعة المستوى 19)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المستشفى قبل إغلاق الملف. — تقرير المستوى 19.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في معالجة شكوى المستشفى وحماية خصوصية المرضى، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 19]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 19. المدام ريناتا يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 19)","سأتابع التنفيذ وأرسل نتيجة معالجة شكوى المستشفى وحماية خصوصية المرضى في الموعد المتفق عليه. وسأرفق إفادة المدام ريناتا دون تغيير مضمونها. — تقرير المستوى 19.",2,500,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في معالجة شكوى المستشفى وحماية خصوصية المرضى، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 19]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 19. (متابعة المستوى 19)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المستشفى دون تجاوز الصلاحيات. — تقرير المستوى 19.",1,0,-1,2,1]]],[20,"السيطرة","sofia","صوفيا","hospital","صوفيا: «في فصل السيطرة، وصلنا إلى تسوية مواعيد العلاج وتوزيع الموارد الطبية. تنظم المتابعة الطبية وتوثيق الشكاوى. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 20، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تسوية مواعيد العلاج وتوزيع الموارد الطبية، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 20]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 20. (متابعة المستوى 20)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المستشفى قبل إغلاق الملف. — تقرير المستوى 20.",4,1500,-2,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تسوية مواعيد العلاج وتوزيع الموارد الطبية، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 20]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 20. (متابعة المستوى 20)","سأتابع التنفيذ وأرسل نتيجة تسوية مواعيد العلاج وتوزيع الموارد الطبية في الموعد المتفق عليه. — تقرير المستوى 20.",1,1000,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تسوية مواعيد العلاج وتوزيع الموارد الطبية، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 20]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 20. (متابعة المستوى 20)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المستشفى دون تجاوز الصلاحيات. — تقرير المستوى 20.",-1,500,1,0,1]]],[21,"الصراع","roco","روكو","bikers","روكو: «في فصل الصراع، وصلنا إلى توحيد قواعد الدراجين وحسم خلاف داخلي. يضبط الانضباط والالتزام وحدود المسؤولية.» الزعماء المنافسون: «الزعماء المنافسون يرسلون موقفًا جماعيًا: يريدون شروطًا معلنة وضمانًا بعدم تجاوز الاتفاق.» هذا هو ملف المستوى 21، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف توحيد قواعد الدراجين وحسم خلاف داخلي، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 21]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 21. (متابعة المستوى 21)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الدراجين قبل إغلاق الملف. — تقرير المستوى 21.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في توحيد قواعد الدراجين وحسم خلاف داخلي، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 21]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 21. الزعماء المنافسون يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 21)","سأتابع التنفيذ وأرسل نتيجة توحيد قواعد الدراجين وحسم خلاف داخلي في الموعد المتفق عليه. وسأرفق إفادة الزعماء المنافسون دون تغيير مضمونها. — تقرير المستوى 21.",2,0,0,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في توحيد قواعد الدراجين وحسم خلاف داخلي، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 21]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 21. (متابعة المستوى 21)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الدراجين دون تجاوز الصلاحيات. — تقرير المستوى 21.",1,-500,-1,2,0]]],[22,"الصراع","victor","فيكتور","mercenary","فيكتور: «في فصل الصراع، وصلنا إلى مراجعة اتفاق الحماية وحدود المسؤولية. يراجع شروط الحماية والانضباط وحدود التكليف. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 22، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة اتفاق الحماية وحدود المسؤولية، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 22]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 22. (متابعة المستوى 22)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المرتزقة قبل إغلاق الملف. — تقرير المستوى 22.",3,1000,-1,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة اتفاق الحماية وحدود المسؤولية، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 22]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 22. (متابعة المستوى 22)","سأتابع التنفيذ وأرسل نتيجة مراجعة اتفاق الحماية وحدود المسؤولية في الموعد المتفق عليه. — تقرير المستوى 22.",1,500,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة اتفاق الحماية وحدود المسؤولية، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 22]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 22. (متابعة المستوى 22)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المرتزقة دون تجاوز الصلاحيات. — تقرير المستوى 22.",1,0,-1,2,1]]],[23,"الصراع","cairo","كايرو","garage","كايرو: «في فصل الصراع، وصلنا إلى تنظيم صيانة المرآب وتسليم المركبات. يتابع الصيانة وسلامة المركبات وسجلات التسليم. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 23، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تنظيم صيانة المرآب وتسليم المركبات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 23]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 23. (متابعة المستوى 23)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المرآب قبل إغلاق الملف. — تقرير المستوى 23.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تنظيم صيانة المرآب وتسليم المركبات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 23]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 23. (متابعة المستوى 23)","سأتابع التنفيذ وأرسل نتيجة تنظيم صيانة المرآب وتسليم المركبات في الموعد المتفق عليه. — تقرير المستوى 23.",2,1000,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تنظيم صيانة المرآب وتسليم المركبات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 23]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 23. (متابعة المستوى 23)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المرآب دون تجاوز الصلاحيات. — تقرير المستوى 23.",1,500,-1,2,1]]],[24,"الصراع","anastasia","أناستازيا","range","أناستازيا: «في فصل الصراع، وصلنا إلى تقييم جاهزية التدريب وسلامة المعدات. تراجع التدريب والسلامة والجاهزية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 24، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تقييم جاهزية التدريب وسلامة المعدات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 24]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 24. (متابعة المستوى 24)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الرماية قبل إغلاق الملف. — تقرير المستوى 24.",2,500,-2,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تقييم جاهزية التدريب وسلامة المعدات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 24]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 24. (متابعة المستوى 24)","سأتابع التنفيذ وأرسل نتيجة تقييم جاهزية التدريب وسلامة المعدات في الموعد المتفق عليه. — تقرير المستوى 24.",1,0,0,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تقييم جاهزية التدريب وسلامة المعدات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 24]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 24. (متابعة المستوى 24)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الرماية دون تجاوز الصلاحيات. — تقرير المستوى 24.",1,-500,-1,0,0]]],[25,"الصراع","zero","زيرو","screens","زيرو: «في فصل الصراع، وصلنا إلى مراجعة أمن الحسابات وسلامة البيانات. يحمي السجلات الرقمية ويتحقق من الصلاحيات. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 25، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة أمن الحسابات وسلامة البيانات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 25]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 25. (متابعة المستوى 25)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الهاكر قبل إغلاق الملف. — تقرير المستوى 25.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة أمن الحسابات وسلامة البيانات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 25]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 25. (متابعة المستوى 25)","سأتابع التنفيذ وأرسل نتيجة مراجعة أمن الحسابات وسلامة البيانات في الموعد المتفق عليه. — تقرير المستوى 25.",2,500,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة أمن الحسابات وسلامة البيانات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 25]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 25. (متابعة المستوى 25)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الهاكر دون تجاوز الصلاحيات. — تقرير المستوى 25.",-1,0,1,2,1]]],[26,"الصراع","valeria","فاليريا","casino","فاليريا: «في فصل الصراع، وصلنا إلى ربط ملف الكازينو بالمراجعة القانونية. تراجع الحسابات والالتزامات وسجلات التشغيل. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 26، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«أرسل الملف إلى أليخاندرو لمراجعته، ثم اربط الرد بمحضر فولكوف والمستندات الرسمية.» [ملف المستوى 26]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 26. (متابعة المستوى 26)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الكازينو قبل إغلاق الملف. — تقرير المستوى 26.",3,1500,-2,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في ربط ملف الكازينو بالمراجعة القانونية، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 26]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 26. (متابعة المستوى 26)","سأتابع التنفيذ وأرسل نتيجة ربط ملف الكازينو بالمراجعة القانونية في الموعد المتفق عليه. — تقرير المستوى 26.",1,1000,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في ربط ملف الكازينو بالمراجعة القانونية، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 26]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 26. (متابعة المستوى 26)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الكازينو دون تجاوز الصلاحيات. — تقرير المستوى 26.",1,500,-1,2,1]]],[27,"الصراع","chef","الشيف","kitchen","الشيف: «في فصل الصراع، وصلنا إلى مراقبة جودة الطعام ومطابقة الفواتير. يراجع الجودة والمخزون والفواتير ومواعيد التوريد. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 27، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراقبة جودة الطعام ومطابقة الفواتير، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 27]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 27. (متابعة المستوى 27)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المطبخ قبل إغلاق الملف. — تقرير المستوى 27.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراقبة جودة الطعام ومطابقة الفواتير، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 27]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 27. (متابعة المستوى 27)","سأتابع التنفيذ وأرسل نتيجة مراقبة جودة الطعام ومطابقة الفواتير في الموعد المتفق عليه. — تقرير المستوى 27.",2,0,0,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراقبة جودة الطعام ومطابقة الفواتير، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 27]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 27. (متابعة المستوى 27)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المطبخ دون تجاوز الصلاحيات. — تقرير المستوى 27.",1,-500,-1,2,0]]],[28,"الصراع","marco","ماركو","bank","ماركو: «في فصل الصراع، وصلنا إلى مراجعة التحويلات والضمانات المصرفية. يطابق الحسابات والتحويلات والضمانات. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 28، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة التحويلات والضمانات المصرفية، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 28]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 28. (متابعة المستوى 28)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل البنك قبل إغلاق الملف. — تقرير المستوى 28.",3,1000,-2,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة التحويلات والضمانات المصرفية، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 28]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 28. (متابعة المستوى 28)","سأتابع التنفيذ وأرسل نتيجة مراجعة التحويلات والضمانات المصرفية في الموعد المتفق عليه. — تقرير المستوى 28.",1,500,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة التحويلات والضمانات المصرفية، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 28]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 28. (متابعة المستوى 28)","سأحدد سبب التعليق وأقدم بديلًا يحفظ البنك دون تجاوز الصلاحيات. — تقرير المستوى 28.",1,0,-1,0,1]]],[29,"الصراع","fini","فيني","port","فيني: «في فصل الصراع، وصلنا إلى تسوية تأخير الشحنات وتوثيق التصاريح. يراجع الشحنات والتصاريح ومواعيد التسليم.» أهل السوق: «أهل السوق يرفعون اعتراضًا جماعيًا على تأخر الشحنات والرسوم غير الواضحة.» هذا هو ملف المستوى 29، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تسوية تأخير الشحنات وتوثيق التصاريح، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 29]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 29. (متابعة المستوى 29)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الميناء قبل إغلاق الملف. — تقرير المستوى 29.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تسوية تأخير الشحنات وتوثيق التصاريح، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 29]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 29. أهل السوق يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 29)","سأتابع التنفيذ وأرسل نتيجة تسوية تأخير الشحنات وتوثيق التصاريح في الموعد المتفق عليه. وسأرفق إفادة أهل السوق دون تغيير مضمونها. — تقرير المستوى 29.",2,1000,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تسوية تأخير الشحنات وتوثيق التصاريح، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 29]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 29. (متابعة المستوى 29)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الميناء دون تجاوز الصلاحيات. — تقرير المستوى 29.",1,500,-1,2,1]]],[30,"الصراع","bruno","برونو","port","برونو: «في فصل الصراع، وصلنا إلى تنسيق الورديات وسجلات الميناء. ينظم الورديات ومسؤوليات التشغيل. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 30، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تنسيق الورديات وسجلات الميناء، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 30]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 30. (متابعة المستوى 30)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الميناء قبل إغلاق الملف. — تقرير المستوى 30.",2,500,-1,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تنسيق الورديات وسجلات الميناء، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 30]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 30. (متابعة المستوى 30)","سأتابع التنفيذ وأرسل نتيجة تنسيق الورديات وسجلات الميناء في الموعد المتفق عليه. — تقرير المستوى 30.",1,0,0,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تنسيق الورديات وسجلات الميناء، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 30]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 30. (متابعة المستوى 30)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الميناء دون تجاوز الصلاحيات. — تقرير المستوى 30.",-1,-500,1,2,0]]],[31,"التوسع","vivian","فيفيان","office","فيفيان: «في فصل التوسع، وصلنا إلى تدقيق صفقة المكتب قبل اعتمادها. تراجع العقود والتكاليف والصلاحيات ومواعيد الالتزام. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 31، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تدقيق صفقة المكتب قبل اعتمادها، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 31]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 31. (متابعة المستوى 31)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المكتب والصفقات قبل إغلاق الملف. — تقرير المستوى 31.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تدقيق صفقة المكتب قبل اعتمادها، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 31]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 31. (متابعة المستوى 31)","سأتابع التنفيذ وأرسل نتيجة تدقيق صفقة المكتب قبل اعتمادها في الموعد المتفق عليه. — تقرير المستوى 31.",2,500,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تدقيق صفقة المكتب قبل اعتمادها، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 31]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 31. (متابعة المستوى 31)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المكتب والصفقات دون تجاوز الصلاحيات. — تقرير المستوى 31.",1,0,-1,2,1]]],[32,"التوسع","giuseppe","جوزيبي","market","جوزيبي: «في فصل التوسع، وصلنا إلى مراجعة رسوم السوق وحماية أصحاب المحلات. يراجع الرسوم المعلنة ويمنع التحصيل غير الموثق. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 32، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«انشر كشفًا معلنًا للرسوم والإيرادات واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة رسوم السوق وحماية أصحاب المحلات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 32]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 32. (متابعة المستوى 32)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل السوق والإتاوات قبل إغلاق الملف. — تقرير المستوى 32.",4,1500,-2,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة رسوم السوق وحماية أصحاب المحلات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 32]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 32. (متابعة المستوى 32)","سأتابع التنفيذ وأرسل نتيجة مراجعة رسوم السوق وحماية أصحاب المحلات في الموعد المتفق عليه. — تقرير المستوى 32.",1,1000,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة رسوم السوق وحماية أصحاب المحلات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 32]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 32. (متابعة المستوى 32)","سأحدد سبب التعليق وأقدم بديلًا يحفظ السوق والإتاوات دون تجاوز الصلاحيات. — تقرير المستوى 32.",1,500,-1,0,1]]],[33,"التوسع","wise","الحكيم","office","الحكيم: «في فصل التوسع، وصلنا إلى استعادة التوازن وتقدير أثر القرارات. يركز على التروي والعدل وقراءة أثر القرار قبل تنفيذه. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 33، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف استعادة التوازن وتقدير أثر القرارات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 33]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 33. (متابعة المستوى 33)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل النصائح قبل إغلاق الملف. — تقرير المستوى 33.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في استعادة التوازن وتقدير أثر القرارات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 33]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 33. (متابعة المستوى 33)","سأتابع التنفيذ وأرسل نتيجة استعادة التوازن وتقدير أثر القرارات في الموعد المتفق عليه. — تقرير المستوى 33.",2,0,0,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في استعادة التوازن وتقدير أثر القرارات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 33]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 33. (متابعة المستوى 33)","سأحدد سبب التعليق وأقدم بديلًا يحفظ النصائح دون تجاوز الصلاحيات. — تقرير المستوى 33.",1,-500,-1,2,0]]],[34,"التوسع","lawyer","أليخاندرو","court","أليخاندرو: «في فصل التوسع، وصلنا إلى تجهيز المستندات القانونية قبل أي التزام. يراجع المستندات والحقوق والإجراءات القانونية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 34، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«أرسل الملف إلى أليخاندرو لمراجعته، ثم اربط الرد بمحضر فولكوف والمستندات الرسمية.» [ملف المستوى 34]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 34. (متابعة المستوى 34)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المحاماة قبل إغلاق الملف. — تقرير المستوى 34.",3,1000,-2,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تجهيز المستندات القانونية قبل أي التزام، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 34]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 34. (متابعة المستوى 34)","سأتابع التنفيذ وأرسل نتيجة تجهيز المستندات القانونية قبل أي التزام في الموعد المتفق عليه. — تقرير المستوى 34.",1,500,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تجهيز المستندات القانونية قبل أي التزام، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 34]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 34. (متابعة المستوى 34)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المحاماة دون تجاوز الصلاحيات. — تقرير المستوى 34.",1,0,-1,2,1]]],[35,"التحالفات","volkov","فولكوف","court","فولكوف: «في فصل التحالفات، وصلنا إلى مراجعة القرار القضائي وتوحيد المستندات. يتابع سلامة الإجراءات وتسلسل المستندات.» دون أدريان: «دون أدريان يطلب أن يكون الرد على الإجراء القضائي موحدًا ومدعومًا بالمستندات.» هذا هو ملف المستوى 35، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«أرسل الملف إلى أليخاندرو لمراجعته، ثم اربط الرد بمحضر فولكوف والمستندات الرسمية.» [ملف المستوى 35]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 35. (متابعة المستوى 35)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المحكمة قبل إغلاق الملف. — تقرير المستوى 35.",3,1500,-2,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة القرار القضائي وتوحيد المستندات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 35]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 35. دون أدريان يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 35)","سأتابع التنفيذ وأرسل نتيجة مراجعة القرار القضائي وتوحيد المستندات في الموعد المتفق عليه. وسأرفق إفادة دون أدريان دون تغيير مضمونها. — تقرير المستوى 35.",2,1000,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة القرار القضائي وتوحيد المستندات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 35]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 35. (متابعة المستوى 35)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المحكمة دون تجاوز الصلاحيات. — تقرير المستوى 35.",-1,500,1,2,1]]],[36,"التحالفات","diego","دييجو","police","دييجو: «في فصل التحالفات، وصلنا إلى التحقق من طلبات الشرطة وتوثيق الردود. يلتزم بالإجراءات الرسمية وتوثيق الطلبات وتجنب التصعيد.» دون سيلفانو: «دون سيلفانو يسأل إن كان ارتفاع التدقيق سيؤثر في الاتفاقات القائمة.» هذا هو ملف المستوى 36، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف التحقق من طلبات الشرطة وتوثيق الردود، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 36]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 36. (متابعة المستوى 36)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل ضابط الشرطة قبل إغلاق الملف. — تقرير المستوى 36.",2,500,-2,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في التحقق من طلبات الشرطة وتوثيق الردود، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 36]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 36. دون سيلفانو يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 36)","سأتابع التنفيذ وأرسل نتيجة التحقق من طلبات الشرطة وتوثيق الردود في الموعد المتفق عليه. وسأرفق إفادة دون سيلفانو دون تغيير مضمونها. — تقرير المستوى 36.",1,0,0,1,1],["«أوقف أي تواصل غير رسمي، واطلب أن تمر المراجعة عبر الإجراء القانوني الموثق.» [ملف المستوى 36]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 36. (متابعة المستوى 36)","سأحدد سبب التعليق وأقدم بديلًا يحفظ ضابط الشرطة دون تجاوز الصلاحيات. — تقرير المستوى 36.",-1,-500,2,0,0]]],[37,"التحالفات","marco","ماركو","bank","ماركو: «في فصل التحالفات، وصلنا إلى موازنة دخل السوق وثقة التجار. يطابق الحسابات والتحويلات والضمانات.» أهل السوق: «أهل السوق يطلبون كشفًا مكتوبًا يوضح الرسوم والخدمات وما تم تحصيله.» هذا هو ملف المستوى 37، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«انشر كشفًا معلنًا للرسوم والإيرادات واطلب مراجعة مستقلة قبل الحسم في ملف موازنة دخل السوق وثقة التجار، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 37]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 37. (متابعة المستوى 37)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل البنك قبل إغلاق الملف. — تقرير المستوى 37.",3,1500,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في موازنة دخل السوق وثقة التجار، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 37]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 37. أهل السوق يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 37)","سأتابع التنفيذ وأرسل نتيجة موازنة دخل السوق وثقة التجار في الموعد المتفق عليه. وسأرفق إفادة أهل السوق دون تغيير مضمونها. — تقرير المستوى 37.",2,500,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في موازنة دخل السوق وثقة التجار، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 37]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 37. (متابعة المستوى 37)","سأحدد سبب التعليق وأقدم بديلًا يحفظ البنك دون تجاوز الصلاحيات. — تقرير المستوى 37.",1,0,-1,2,1]]],[38,"التحالفات","giuseppe","جوزيبي","market","جوزيبي: «في فصل التحالفات، وصلنا إلى تسوية اعتراضات التجار على الرسوم. يراجع الرسوم المعلنة ويمنع التحصيل غير الموثق.» أهل السوق: «أهل السوق يربطون استمرار النشاط بثبات الرسوم وسرعة معالجة الاعتراضات.» هذا هو ملف المستوى 38، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«انشر كشفًا معلنًا للرسوم والإيرادات واطلب مراجعة مستقلة قبل الحسم في ملف تسوية اعتراضات التجار على الرسوم، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 38]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 38. (متابعة المستوى 38)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل السوق والإتاوات قبل إغلاق الملف. — تقرير المستوى 38.",4,1500,-1,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تسوية اعتراضات التجار على الرسوم، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 38]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 38. أهل السوق يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 38)","سأتابع التنفيذ وأرسل نتيجة تسوية اعتراضات التجار على الرسوم في الموعد المتفق عليه. وسأرفق إفادة أهل السوق دون تغيير مضمونها. — تقرير المستوى 38.",1,1000,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تسوية اعتراضات التجار على الرسوم، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 38]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 38. (متابعة المستوى 38)","سأحدد سبب التعليق وأقدم بديلًا يحفظ السوق والإتاوات دون تجاوز الصلاحيات. — تقرير المستوى 38.",1,500,-1,2,1]]],[39,"التحالفات","vivian","فيفيان","office","فيفيان: «في فصل التحالفات، وصلنا إلى مراجعة العقود المشتركة وحدود الصلاحيات. تراجع العقود والتكاليف والصلاحيات ومواعيد الالتزام. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 39، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة العقود المشتركة وحدود الصلاحيات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 39]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 39. (متابعة المستوى 39)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المكتب والصفقات قبل إغلاق الملف. — تقرير المستوى 39.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة العقود المشتركة وحدود الصلاحيات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 39]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 39. (متابعة المستوى 39)","سأتابع التنفيذ وأرسل نتيجة مراجعة العقود المشتركة وحدود الصلاحيات في الموعد المتفق عليه. — تقرير المستوى 39.",2,0,0,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة العقود المشتركة وحدود الصلاحيات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 39]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 39. (متابعة المستوى 39)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المكتب والصفقات دون تجاوز الصلاحيات. — تقرير المستوى 39.",1,-500,-1,2,0]]],[40,"التحالفات","victor","فيكتور","mercenary","فيكتور: «في فصل التحالفات، وصلنا إلى تقييم اتفاق الحماية ومصداقية الالتزام. يراجع شروط الحماية والانضباط وحدود التكليف.» الزعماء المنافسون: «الزعماء المنافسون يطلبون ضمانات متبادلة ويؤكدون أنهم سيتابعون الالتزام.» هذا هو ملف المستوى 40، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تقييم اتفاق الحماية ومصداقية الالتزام، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 40]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 40. (متابعة المستوى 40)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المرتزقة قبل إغلاق الملف. — تقرير المستوى 40.",3,1000,-2,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تقييم اتفاق الحماية ومصداقية الالتزام، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 40]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 40. الزعماء المنافسون يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 40)","سأتابع التنفيذ وأرسل نتيجة تقييم اتفاق الحماية ومصداقية الالتزام في الموعد المتفق عليه. وسأرفق إفادة الزعماء المنافسون دون تغيير مضمونها. — تقرير المستوى 40.",1,500,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تقييم اتفاق الحماية ومصداقية الالتزام، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 40]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 40. (متابعة المستوى 40)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المرتزقة دون تجاوز الصلاحيات. — تقرير المستوى 40.",-1,0,1,0,1]]],[41,"التحالفات","roco","روكو","bikers","روكو: «في فصل التحالفات، وصلنا إلى ضبط قواعد الدراجين عند توسع التحالف. يضبط الانضباط والالتزام وحدود المسؤولية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 41، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف ضبط قواعد الدراجين عند توسع التحالف، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 41]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 41. (متابعة المستوى 41)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الدراجين قبل إغلاق الملف. — تقرير المستوى 41.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في ضبط قواعد الدراجين عند توسع التحالف، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 41]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 41. (متابعة المستوى 41)","سأتابع التنفيذ وأرسل نتيجة ضبط قواعد الدراجين عند توسع التحالف في الموعد المتفق عليه. — تقرير المستوى 41.",2,1000,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في ضبط قواعد الدراجين عند توسع التحالف، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 41]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 41. (متابعة المستوى 41)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الدراجين دون تجاوز الصلاحيات. — تقرير المستوى 41.",1,500,-1,2,1]]],[42,"التحالفات","fini","فيني","port","فيني: «في فصل التحالفات، وصلنا إلى تأمين إجراءات الشحن ومراجعة السجلات. يراجع الشحنات والتصاريح ومواعيد التسليم. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 42، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تأمين إجراءات الشحن ومراجعة السجلات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 42]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 42. (متابعة المستوى 42)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الميناء قبل إغلاق الملف. — تقرير المستوى 42.",2,500,-1,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تأمين إجراءات الشحن ومراجعة السجلات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 42]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 42. (متابعة المستوى 42)","سأتابع التنفيذ وأرسل نتيجة تأمين إجراءات الشحن ومراجعة السجلات في الموعد المتفق عليه. — تقرير المستوى 42.",1,0,0,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تأمين إجراءات الشحن ومراجعة السجلات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 42]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 42. (متابعة المستوى 42)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الميناء دون تجاوز الصلاحيات. — تقرير المستوى 42.",1,-500,-1,2,0]]],[43,"التحالفات","bruno","برونو","port","برونو: «في فصل التحالفات، وصلنا إلى توزيع مسؤوليات الميناء بين الأطراف. ينظم الورديات ومسؤوليات التشغيل.» الزعماء المنافسون: «الزعماء المنافسون يختلفون على توزيع المسؤوليات ويطلبون صيغة واحدة قابلة للمراجعة.» هذا هو ملف المستوى 43، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف توزيع مسؤوليات الميناء بين الأطراف، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 43]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 43. (متابعة المستوى 43)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الميناء قبل إغلاق الملف. — تقرير المستوى 43.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في توزيع مسؤوليات الميناء بين الأطراف، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 43]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 43. الزعماء المنافسون يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 43)","سأتابع التنفيذ وأرسل نتيجة توزيع مسؤوليات الميناء بين الأطراف في الموعد المتفق عليه. وسأرفق إفادة الزعماء المنافسون دون تغيير مضمونها. — تقرير المستوى 43.",2,500,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في توزيع مسؤوليات الميناء بين الأطراف، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 43]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 43. (متابعة المستوى 43)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الميناء دون تجاوز الصلاحيات. — تقرير المستوى 43.",1,0,-1,2,1]]],[44,"التحالفات","cairo","كايرو","garage","كايرو: «في فصل التحالفات، وصلنا إلى مراجعة صيانة المركبات وتكاليف التشغيل. يتابع الصيانة وسلامة المركبات وسجلات التسليم. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 44، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة صيانة المركبات وتكاليف التشغيل، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 44]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 44. (متابعة المستوى 44)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المرآب قبل إغلاق الملف. — تقرير المستوى 44.",4,1500,-2,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة صيانة المركبات وتكاليف التشغيل، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 44]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 44. (متابعة المستوى 44)","سأتابع التنفيذ وأرسل نتيجة مراجعة صيانة المركبات وتكاليف التشغيل في الموعد المتفق عليه. — تقرير المستوى 44.",1,1000,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة صيانة المركبات وتكاليف التشغيل، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 44]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 44. (متابعة المستوى 44)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المرآب دون تجاوز الصلاحيات. — تقرير المستوى 44.",1,500,-1,0,1]]],[45,"التحالفات","valeria","فاليريا","casino","فاليريا: «في فصل التحالفات، وصلنا إلى تدقيق حسابات الكازينو والالتزامات. تراجع الحسابات والالتزامات وسجلات التشغيل. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 45، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تدقيق حسابات الكازينو والالتزامات، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 45]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 45. (متابعة المستوى 45)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الكازينو قبل إغلاق الملف. — تقرير المستوى 45.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تدقيق حسابات الكازينو والالتزامات، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 45]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 45. (متابعة المستوى 45)","سأتابع التنفيذ وأرسل نتيجة تدقيق حسابات الكازينو والالتزامات في الموعد المتفق عليه. — تقرير المستوى 45.",2,0,0,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تدقيق حسابات الكازينو والالتزامات، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 45]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 45. (متابعة المستوى 45)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الكازينو دون تجاوز الصلاحيات. — تقرير المستوى 45.",-1,-500,1,2,0]]],[46,"حرب النفوذ","zero","زيرو","screens","زيرو: «في فصل حرب النفوذ، وصلنا إلى حماية السجلات أثناء تصاعد حرب النفوذ. يحمي السجلات الرقمية ويتحقق من الصلاحيات.» دون سيلفانو: «دون سيلفانو يطلب توضيحًا مكتوبًا لما يجوز تداوله من معلومات أثناء التوتر.» هذا هو ملف المستوى 46، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف حماية السجلات أثناء تصاعد حرب النفوذ، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 46]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 46. (متابعة المستوى 46)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الهاكر قبل إغلاق الملف. — تقرير المستوى 46.",3,1000,-1,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في حماية السجلات أثناء تصاعد حرب النفوذ، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 46]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 46. دون سيلفانو يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 46)","سأتابع التنفيذ وأرسل نتيجة حماية السجلات أثناء تصاعد حرب النفوذ في الموعد المتفق عليه. وسأرفق إفادة دون سيلفانو دون تغيير مضمونها. — تقرير المستوى 46.",1,500,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في حماية السجلات أثناء تصاعد حرب النفوذ، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 46]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 46. (متابعة المستوى 46)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الهاكر دون تجاوز الصلاحيات. — تقرير المستوى 46.",1,0,-1,2,1]]],[47,"حرب النفوذ","anastasia","أناستازيا","range","أناستازيا: «في فصل حرب النفوذ، وصلنا إلى اختبار العدل عند ارتفاع الهيبة. تراجع التدريب والسلامة والجاهزية.» دون أدريان: «دون أدريان يختبر ما إذا كانت الهيبة ستُستخدم للإنصاف أم لإسكات الاعتراض.» هذا هو ملف المستوى 47، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف اختبار العدل عند ارتفاع الهيبة، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 47]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 47. (متابعة المستوى 47)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الرماية قبل إغلاق الملف. — تقرير المستوى 47.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في اختبار العدل عند ارتفاع الهيبة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 47]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 47. دون أدريان يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 47)","سأتابع التنفيذ وأرسل نتيجة اختبار العدل عند ارتفاع الهيبة في الموعد المتفق عليه. وسأرفق إفادة دون أدريان دون تغيير مضمونها. — تقرير المستوى 47.",2,1000,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في اختبار العدل عند ارتفاع الهيبة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 47]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 47. (متابعة المستوى 47)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الرماية دون تجاوز الصلاحيات. — تقرير المستوى 47.",1,500,-1,2,1]]],[48,"حرب النفوذ","clara","كلارا","hospital","كلارا: «في فصل حرب النفوذ، وصلنا إلى حماية المرضى من ضغط النفوذ. تحمي خصوصية المرضى وتراجع الشكاوى والأولويات الطبية.» المدام ريناتا: «المدام ريناتا تطلب معالجة الشكوى الطبية دون استغلال اسم العائلة أو نفوذها.» هذا هو ملف المستوى 48، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف حماية المرضى من ضغط النفوذ، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 48]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 48. (متابعة المستوى 48)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المستشفى قبل إغلاق الملف. — تقرير المستوى 48.",2,500,-2,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في حماية المرضى من ضغط النفوذ، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 48]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 48. المدام ريناتا يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 48)","سأتابع التنفيذ وأرسل نتيجة حماية المرضى من ضغط النفوذ في الموعد المتفق عليه. وسأرفق إفادة المدام ريناتا دون تغيير مضمونها. — تقرير المستوى 48.",1,0,0,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في حماية المرضى من ضغط النفوذ، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 48]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 48. (متابعة المستوى 48)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المستشفى دون تجاوز الصلاحيات. — تقرير المستوى 48.",1,-500,-1,0,0]]],[49,"حرب النفوذ","sofia","صوفيا","hospital","صوفيا: «في فصل حرب النفوذ، وصلنا إلى متابعة المستشفى ومنع تضارب المصالح. تنظم المتابعة الطبية وتوثيق الشكاوى.» المدام ريناتا: «المدام ريناتا تتابع التزام المستشفى بالخصوصية وتطلب تقريرًا مفهومًا للأسرة.» هذا هو ملف المستوى 49، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف متابعة المستشفى ومنع تضارب المصالح، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 49]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 49. (متابعة المستوى 49)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المستشفى قبل إغلاق الملف. — تقرير المستوى 49.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في متابعة المستشفى ومنع تضارب المصالح، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 49]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 49. المدام ريناتا يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 49)","سأتابع التنفيذ وأرسل نتيجة متابعة المستشفى ومنع تضارب المصالح في الموعد المتفق عليه. وسأرفق إفادة المدام ريناتا دون تغيير مضمونها. — تقرير المستوى 49.",2,500,-1,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في متابعة المستشفى ومنع تضارب المصالح، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 49]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 49. (متابعة المستوى 49)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المستشفى دون تجاوز الصلاحيات. — تقرير المستوى 49.",1,0,-1,2,1]]],[50,"حرب النفوذ","chef","الشيف","kitchen","الشيف: «في فصل حرب النفوذ، وصلنا إلى ضبط التوريد والجودة في المطبخ. يراجع الجودة والمخزون والفواتير ومواعيد التوريد. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 50، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف ضبط التوريد والجودة في المطبخ، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 50]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 50. (متابعة المستوى 50)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المطبخ قبل إغلاق الملف. — تقرير المستوى 50.",4,1500,-1,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في ضبط التوريد والجودة في المطبخ، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 50]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 50. (متابعة المستوى 50)","سأتابع التنفيذ وأرسل نتيجة ضبط التوريد والجودة في المطبخ في الموعد المتفق عليه. — تقرير المستوى 50.",1,1000,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في ضبط التوريد والجودة في المطبخ، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 50]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 50. (متابعة المستوى 50)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المطبخ دون تجاوز الصلاحيات. — تقرير المستوى 50.",-1,500,1,2,1]]],[51,"حرب النفوذ","lawyer","أليخاندرو","court","أليخاندرو: «في فصل حرب النفوذ، وصلنا إلى ربط دفاع المحامي بسجلات الشرطة. يراجع المستندات والحقوق والإجراءات القانونية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 51، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«أرسل الملف إلى أليخاندرو لمراجعته، ثم اربط الرد بمحضر فولكوف والمستندات الرسمية.» [ملف المستوى 51]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 51. (متابعة المستوى 51)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المحاماة قبل إغلاق الملف. — تقرير المستوى 51.",3,500,-2,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في ربط دفاع المحامي بسجلات الشرطة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 51]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 51. (متابعة المستوى 51)","سأتابع التنفيذ وأرسل نتيجة ربط دفاع المحامي بسجلات الشرطة في الموعد المتفق عليه. — تقرير المستوى 51.",2,0,0,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في ربط دفاع المحامي بسجلات الشرطة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 51]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 51. (متابعة المستوى 51)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المحاماة دون تجاوز الصلاحيات. — تقرير المستوى 51.",1,-500,-1,2,0]]],[52,"حرب النفوذ","volkov","فولكوف","court","فولكوف: «في فصل حرب النفوذ، وصلنا إلى مراجعة إجراءات المحكمة والأدلة. يتابع سلامة الإجراءات وتسلسل المستندات.» دون أدريان: «دون أدريان يطلب ألا يُضغط على الشهود أو تُستخدم المحكمة لتصفية الخلافات.» هذا هو ملف المستوى 52، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«أرسل الملف إلى أليخاندرو لمراجعته، ثم اربط الرد بمحضر فولكوف والمستندات الرسمية.» [ملف المستوى 52]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 52. (متابعة المستوى 52)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المحكمة قبل إغلاق الملف. — تقرير المستوى 52.",3,1000,-2,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة إجراءات المحكمة والأدلة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 52]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 52. دون أدريان يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 52)","سأتابع التنفيذ وأرسل نتيجة مراجعة إجراءات المحكمة والأدلة في الموعد المتفق عليه. وسأرفق إفادة دون أدريان دون تغيير مضمونها. — تقرير المستوى 52.",1,500,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة إجراءات المحكمة والأدلة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 52]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 52. (متابعة المستوى 52)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المحكمة دون تجاوز الصلاحيات. — تقرير المستوى 52.",1,0,-1,0,1]]],[53,"حرب النفوذ","diego","دييجو","police","دييجو: «في فصل حرب النفوذ، وصلنا إلى احتواء ارتفاع حرارة الشرطة دون تصعيد. يلتزم بالإجراءات الرسمية وتوثيق الطلبات وتجنب التصعيد.» دون سيلفانو: «دون سيلفانو يراقب ارتفاع حرارة الشرطة ويريد معرفة ما إذا كان الاتفاق سيصمد.» هذا هو ملف المستوى 53، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف احتواء ارتفاع حرارة الشرطة دون تصعيد، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 53]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 53. (متابعة المستوى 53)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل ضابط الشرطة قبل إغلاق الملف. — تقرير المستوى 53.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في احتواء ارتفاع حرارة الشرطة دون تصعيد، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 53]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 53. دون سيلفانو يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 53)","سأتابع التنفيذ وأرسل نتيجة احتواء ارتفاع حرارة الشرطة دون تصعيد في الموعد المتفق عليه. وسأرفق إفادة دون سيلفانو دون تغيير مضمونها. — تقرير المستوى 53.",2,1000,-1,2,1],["«أوقف أي تواصل غير رسمي، واطلب أن تمر المراجعة عبر الإجراء القانوني الموثق.» [ملف المستوى 53]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 53. (متابعة المستوى 53)","سأحدد سبب التعليق وأقدم بديلًا يحفظ ضابط الشرطة دون تجاوز الصلاحيات. — تقرير المستوى 53.",-1,500,2,2,1]]],[54,"حرب النفوذ","wise","الحكيم","office","الحكيم: «في فصل حرب النفوذ، وصلنا إلى استعادة الثقة ومراجعة أسباب التراجع. يركز على التروي والعدل وقراءة أثر القرار قبل تنفيذه. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 54، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف استعادة الثقة ومراجعة أسباب التراجع، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 54]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 54. (متابعة المستوى 54)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل النصائح قبل إغلاق الملف. — تقرير المستوى 54.",2,500,-1,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في استعادة الثقة ومراجعة أسباب التراجع، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 54]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 54. (متابعة المستوى 54)","سأتابع التنفيذ وأرسل نتيجة استعادة الثقة ومراجعة أسباب التراجع في الموعد المتفق عليه. — تقرير المستوى 54.",1,0,0,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في استعادة الثقة ومراجعة أسباب التراجع، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 54]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 54. (متابعة المستوى 54)","سأحدد سبب التعليق وأقدم بديلًا يحفظ النصائح دون تجاوز الصلاحيات. — تقرير المستوى 54.",1,-500,-1,2,0]]],[55,"حرب النفوذ","vivian","فيفيان","office","فيفيان: «في فصل حرب النفوذ، وصلنا إلى إغلاق التزامات المكتب بشروط واضحة. تراجع العقود والتكاليف والصلاحيات ومواعيد الالتزام. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 55، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف إغلاق التزامات المكتب بشروط واضحة، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 55]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 55. (متابعة المستوى 55)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المكتب والصفقات قبل إغلاق الملف. — تقرير المستوى 55.",3,1000,-1,3,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في إغلاق التزامات المكتب بشروط واضحة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 55]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 55. (متابعة المستوى 55)","سأتابع التنفيذ وأرسل نتيجة إغلاق التزامات المكتب بشروط واضحة في الموعد المتفق عليه. — تقرير المستوى 55.",2,500,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في إغلاق التزامات المكتب بشروط واضحة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 55]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 55. (متابعة المستوى 55)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المكتب والصفقات دون تجاوز الصلاحيات. — تقرير المستوى 55.",-1,0,1,2,1]]],[56,"العرش","giuseppe","جوزيبي","market","جوزيبي: «في فصل العرش، وصلنا إلى حسم ملف السوق والإتاوات الموثقة. يراجع الرسوم المعلنة ويمنع التحصيل غير الموثق.» أهل السوق: «أهل السوق يطلبون مراجعة جماعية للرسوم وإعلان أي تعديل قبل تطبيقه.» هذا هو ملف المستوى 56، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«انشر كشفًا معلنًا للرسوم والإيرادات واطلب مراجعة مستقلة قبل الحسم في ملف حسم ملف السوق والإتاوات الموثقة، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 56]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 56. (متابعة المستوى 56)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل السوق والإتاوات قبل إغلاق الملف. — تقرير المستوى 56.",4,1500,-2,4,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في حسم ملف السوق والإتاوات الموثقة، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 56]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 56. أهل السوق يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 56)","سأتابع التنفيذ وأرسل نتيجة حسم ملف السوق والإتاوات الموثقة في الموعد المتفق عليه. وسأرفق إفادة أهل السوق دون تغيير مضمونها. — تقرير المستوى 56.",1,1000,-1,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في حسم ملف السوق والإتاوات الموثقة، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 56]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 56. (متابعة المستوى 56)","سأحدد سبب التعليق وأقدم بديلًا يحفظ السوق والإتاوات دون تجاوز الصلاحيات. — تقرير المستوى 56.",1,500,-1,0,1]]],[57,"العرش","marco","ماركو","bank","ماركو: «في فصل العرش، وصلنا إلى تثبيت الحسابات والالتزامات المالية. يطابق الحسابات والتحويلات والضمانات. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 57، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف تثبيت الحسابات والالتزامات المالية، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 57]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 57. (متابعة المستوى 57)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل البنك قبل إغلاق الملف. — تقرير المستوى 57.",2,500,-1,2,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في تثبيت الحسابات والالتزامات المالية، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 57]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 57. (متابعة المستوى 57)","سأتابع التنفيذ وأرسل نتيجة تثبيت الحسابات والالتزامات المالية في الموعد المتفق عليه. — تقرير المستوى 57.",2,0,0,2,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في تثبيت الحسابات والالتزامات المالية، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 57]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 57. (متابعة المستوى 57)","سأحدد سبب التعليق وأقدم بديلًا يحفظ البنك دون تجاوز الصلاحيات. — تقرير المستوى 57.",1,-500,-1,2,0]]],[58,"العرش","victor","فيكتور","mercenary","فيكتور: «في فصل العرش، وصلنا إلى مراجعة حدود الحماية قبل القرار الأخير. يراجع شروط الحماية والانضباط وحدود التكليف.» الزعماء المنافسون: «الزعماء المنافسون يطلبون تأكيدًا أخيرًا على حدود الاتفاق وآلية فض النزاع.» هذا هو ملف المستوى 58، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة حدود الحماية قبل القرار الأخير، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 58]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 58. (متابعة المستوى 58)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل المرتزقة قبل إغلاق الملف. — تقرير المستوى 58.",3,1000,-1,3,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة حدود الحماية قبل القرار الأخير، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 58]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 58. الزعماء المنافسون يطلب أن يظل موقفه الجماعي/الشخصي مثبتًا في المحضر. (متابعة المستوى 58)","سأتابع التنفيذ وأرسل نتيجة مراجعة حدود الحماية قبل القرار الأخير في الموعد المتفق عليه. وسأرفق إفادة الزعماء المنافسون دون تغيير مضمونها. — تقرير المستوى 58.",1,500,-1,3,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة حدود الحماية قبل القرار الأخير، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 58]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 58. (متابعة المستوى 58)","سأحدد سبب التعليق وأقدم بديلًا يحفظ المرتزقة دون تجاوز الصلاحيات. — تقرير المستوى 58.",1,0,-1,2,1]]],[59,"العرش","roco","روكو","bikers","روكو: «في فصل العرش، وصلنا إلى اختبار ولاء الدراجين والانضباط. يضبط الانضباط والالتزام وحدود المسؤولية. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 59، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف اختبار ولاء الدراجين والانضباط، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 59]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 59. (متابعة المستوى 59)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل الدراجين قبل إغلاق الملف. — تقرير المستوى 59.",4,1500,-1,4,2],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في اختبار ولاء الدراجين والانضباط، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 59]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 59. (متابعة المستوى 59)","سأتابع التنفيذ وأرسل نتيجة اختبار ولاء الدراجين والانضباط في الموعد المتفق عليه. — تقرير المستوى 59.",2,1000,-1,4,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في اختبار ولاء الدراجين والانضباط، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 59]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 59. (متابعة المستوى 59)","سأحدد سبب التعليق وأقدم بديلًا يحفظ الدراجين دون تجاوز الصلاحيات. — تقرير المستوى 59.",1,500,-1,2,1]]],[60,"العرش","wise","الحكيم","office","الحكيم: «في فصل العرش، وصلنا إلى مراجعة حصيلة العرش قبل تثبيت القرار. يركز على التروي والعدل وقراءة أثر القرار قبل تنفيذه. أحتاج قرارك قبل اعتماد الخطوة التالية، مع توضيح أثره على الهيبة والدخل والولاء وحرارة الشرطة.» هذا هو ملف المستوى 60، ولا يُغلق قبل تسجيل القرار ومراجعته.",[["«اعتمد سجلًا مكتوبًا واطلب مراجعة مستقلة قبل الحسم في ملف مراجعة حصيلة العرش قبل تثبيت القرار، ولا تعتمد أي معلومة غير مثبتة.» [ملف المستوى 60]","«لن نعتمد قرارًا لا يمكن تفسيره.» سأطلب نسخة من المستندات الخاصة بالمستوى 60. (متابعة المستوى 60)","سأجمع السجلات وأرفع خلاصة قابلة للتدقيق. وسأربطها بسجل النصائح قبل إغلاق الملف. — تقرير المستوى 60.",2,500,-2,2,1],["«امنح المسؤول مهلة محددة مع متابعة النتيجة في مراجعة حصيلة العرش قبل تثبيت القرار، مع تحديد المسؤول والموعد كتابةً.» [ملف المستوى 60]","«المهلة واضحة، والمحاسبة ستكون على النتيجة.» لا أريد وعدًا مفتوحًا؛ أريد موعدًا محددًا للمستوى 60. (متابعة المستوى 60)","سأتابع التنفيذ وأرسل نتيجة مراجعة حصيلة العرش قبل تثبيت القرار في الموعد المتفق عليه. — تقرير المستوى 60.",1,0,0,1,1],["«أوقف الإجراء المختلف عليه حتى تتضح المسؤولية في مراجعة حصيلة العرش قبل تثبيت القرار، ثم اعرض البدائل قبل استئناف الإجراء.» [ملف المستوى 60]","«لا أريد أن يتحول الغموض إلى مشكلة أكبر.» التوقف المنظم أفضل من قرار متسرع في المستوى 60. (متابعة المستوى 60)","سأحدد سبب التعليق وأقدم بديلًا يحفظ النصائح دون تجاوز الصلاحيات. — تقرير المستوى 60.",-1,-500,1,0,0]]]];
const CONDITIONAL_BRANCHES = [["prestige>=70",47,"شرطي","don","دون أدريان","office","دون أدريان: «هيبتك مرتفعة الآن. هل ستسمح بسماع الاعتراض أم ستعتبره تحديًا؟»",[["«افتح باب الاعتراض وسجل الرد دون تمييز.»","«الهيبة لا تعفينا من الإنصاف.»","«سأثبت الاعتراض وأراجع الوقائع بنفسي.»",3,0,-1,4,1],["«اطلب من كل طرف تقديم مستنده قبل الحكم.»","«لن يُحسم خلاف بلا مستند.»","«سأقارن الإفادات وأرفع نتيجة واضحة.»",2,500,-1,3,1],["«أجّل القرار حتى يسمع الجميع.»","«التأجيل هنا يمنع ظلمًا متسرعًا.»","«سأحدد جلسة مراجعة وأبلغ الأطراف.»",1,0,0,2,0]]],["prestige<=35",53,"شرطي","silvano","دون سيلفانو","office","دون سيلفانو: «الهيبة تراجعت، والناس لم تعد تصدق الوعود. ما خطتك لاستعادة الثقة؟»",[["«اعترف بالخلل وأعلن خطة تصحيح بمواعيد.»","«لا فائدة من تبرير الخطأ.»","«سأتابع التنفيذ علنًا وأراجع التقدم.»",4,-500,-1,5,1],["«استمع إلى ممثلي الأطراف قبل أي قرار.»","«لن أتجاهل الشكاوى المتراكمة.»","«سأوثق المطالب وأرد عليها واحدةً واحدة.»",3,0,-1,4,0],["«ابدأ بملف واحد قابل للقياس وأظهر نتيجته.»","«النتيجة الملموسة أفضل من الكلام.»","«سأقدم تقريرًا قصيرًا بعد اكتمال المراجعة.»",2,500,0,3,1]]],["loyalty<=30",38,"شرطي","giuseppe","أهل السوق","market","أهل السوق: «الولاء في السوق منخفض، وبعض التجار يرفضون التعامل قبل التحقق من الحسابات.»",[["«راجع التحصيل مع ممثلين عن التجار وانشر النتيجة.»","«لن نطلب الثقة قبل تقديم الدليل.»","«سأعرض كشفًا موثقًا وأصحح أي خطأ.»",3,1000,-2,6,1],["«جمّد الرسوم المختلف عليها حتى تنتهي المراجعة.»","«لا تحصيل قبل توضيح سبب الرسم.»","«سأعيد المبالغ المثبت عدم استحقاقها.»",2,-500,-1,5,0],["«افتح سجل اعتراضات بموعد رد معلن.»","«كل اعتراض سيحصل على رقم متابعة.»","«سأتابع الشكاوى حتى إغلاقها.»",2,500,-1,4,1]]],["heat>=70",36,"شرطي","diego","دييجو","police","دييجو: «حرارة الشرطة مرتفعة، وأي خطوة غير موثقة قد توسع نطاق التدقيق. أحتاج قرارًا قانونيًا واضحًا.»",[["«سلّم المستندات المطلوبة عبر القناة الرسمية واحتفظ بإيصال.»","«لا تواصل جانبيًا ولا إتلاف لأي سجل.»","«سأوثق التسليم وأبلغك بما تم.»",2,-500,-4,2,0],["«اطلب تحديد نطاق الطلب كتابةً قبل الرد.»","«سنجيب على الطلب المحدد فقط وبموعد واضح.»","«سأطلب توضيحًا رسميًا وأحفظ نسخة.»",1,0,-2,1,0],["«استعن بأليخاندرو لمراجعة الرد قبل تقديمه.»","«المحامي سيراجع سلامة الإجراء.»","«سأرسل الملف للمحامي وألتزم بالإجراء.»",2,-500,-3,2,1]]],["betrayal_no_evidence",21,"شرطي","roco","روكو","bikers","روكو: «هناك شك في خيانة أحد أفراد المجموعة، لكن لا يوجد دليل مكتمل. هل نتحقق أم نعاقب؟»",[["«افحص السجلات واسمع أقوال الأطراف قبل أي اتهام.»","«الشك وحده لا يثبت الخيانة.»","«سأوثق نتيجة الفحص وأحفظ حق الجميع.»",3,0,-1,4,1],["«قيّد الصلاحية مؤقتًا مع مراجعة محايدة.»","«الإجراء مؤقت وليس حكمًا نهائيًا.»","«سأحدد مدة التقييد وأراجعها.»",1,-500,0,1,1],["«اطلب دليلًا مستقلًا ثم قرر.»","«لن نعاقب شخصًا بلا تحقق.»","«سأعرض الدليل قبل أي قرار.»",2,0,-1,3,0]]],["betrayal_evidence",22,"شرطي","victor","فيكتور","mercenary","فيكتور: «اكتمل التحقق من مخالفة الاتفاق، وأصبحت لدينا مستندات قابلة للمراجعة. المطلوب قرار متناسب.»",[["«اعرض الأدلة على أليخاندرو واتبع بنود الاتفاق.»","«القرار سيكون على الوقائع لا الشائعات.»","«سأحفظ الأدلة وأرفع توصية قانونية.»",3,-500,-2,2,2],["«اسحب الصلاحيات محل المخالفة بعد توثيقها.»","«سألتزم بما يثبته المحضر.»","«سأبلغ المسؤولين بالتغيير المحدد.»",2,0,1,-2,2],["«اطلب جلسة مواجهة موثقة قبل تثبيت الجزاء.»","«كل طرف سيحصل على فرصة للرد.»","«سأوثق الرد ثم أعتمد الإجراء.»",2,-500,-1,1,1]]],["heat>=70",17,"شرطي","volkov","فولكوف","court","فولكوف: «الملف أمام المحكمة يحتاج تسلسلًا واضحًا للمستندات، خصوصًا مع ارتفاع حرارة الشرطة.»",[["«رتب المستندات زمنيًا واربط كل إفادة بمصدرها.»","«سلامة الملف أهم من سرعة الإيداع.»","«سأجهز فهرسًا وأحفظ نسخة من كل مستند.»",2,-500,-3,2,1],["«اطلب مراجعة أليخاندرو قبل الإيداع.»","«سأراجع الصياغة قبل اعتمادها.»","«سأرسل نسخة للمحامي وأثبت الملاحظات.»",2,-500,-2,2,1],["«قدّم ما طُلب رسميًا دون إضافة غير موثقة.»","«لن نضيف ادعاءً بلا سند.»","«سأوثق ما تم تسليمه وما بقي.»",1,0,-1,1,0]]]];

function branchConditionMet(s, cond, prestige, heat) {
  const flags = s.flags || {};
  const suspicion = (s.loyalty || 50) <= 35 || Object.keys(flags).some((k) => k.startsWith("betrayal_") && flags[k]);
  if (cond === "prestige>=70") return (prestige == null ? 10 : prestige) >= 70;
  if (cond === "prestige<=35") return (prestige == null ? 10 : prestige) <= 35;
  if (cond === "loyalty<=30") return (s.loyalty || 50) <= 30;
  if (cond === "heat>=70") return (heat || 0) >= 70;
  if (cond === "betrayal_no_evidence") return suspicion && !flags.evidence_verified;
  if (cond === "betrayal_evidence") return suspicion && !!flags.evidence_verified;
  return false;
}
function levelDialogueFor(s, prestige, heat) {
  const done = s.level_dialogue_done || {};
  const branchDone = s.conditional_branch_done || {};
  for (let i = 0; i < CONDITIONAL_BRANCHES.length; i++) {
    const b = CONDITIONAL_BRANCHES[i];
    if (branchDone[i] !== undefined || !branchConditionMet(s, b[0], prestige, heat)) continue;
    if (b[0] === "prestige<=35" && Object.keys(done).length < 5) continue; // التراجع بعد تقدم فعلي
    const row = b.slice(1);
    return { id: "branch-" + i, branch: i, condition: b[0], level: row[0], chapter: row[1],
      character: row[2], from: row[3], scene: row[4],
      title: "فرع شرطي — " + row[3], text: row[5], choices: row[6].map((c) => c[0]),
      step: row[0], total: 120, done_count: Object.keys(done).length };
  }
  for (let n = 1; n <= 60; n++) {
    for (const variant of ["base", "expanded"]) {
      const key = variant === "base" ? n : "x" + n;
      if (done[key] !== undefined) continue;
      const row = variant === "base" ? LEVEL_DIALOGUES[n - 1] : EXPANDED_LEVEL_DIALOGUES[n - 1];
      return { id: (variant === "base" ? "lvl-" : "lvlx-") + n, variant, level: row[0], chapter: row[1],
        character: row[2], from: row[3], scene: row[4],
        title: "حوار المستوى " + row[0] + " — " + row[1] + (variant === "expanded" ? " (موسع)" : ""),
        text: row[5], choices: row[6].map((c) => c[0]),
        step: row[0], total: 120, done_count: Object.keys(done).length };
    }
  }
  return { completed: true, total: 120, done_count: 120 };
}

const DIALOGUE_COOLDOWN_SECONDS = 300;
// اختيار الحوار الحالي: حوارات دفعة ChatGPT المحسومة تُتخطى حتى لا
// تتكرر مكافأة الاختيار نفسه، والحوارات القديمة تدور كما هي.
function pickDialogueItem(s, charId) {
  const lib = DIALOGUE_LIBRARY[charId];
  if (!lib || !lib.items.length) return null;
  const seq = (s.char_dialogue_seq || {})[charId] || 0;
  const done = s.dialogue_done || {};
  for (let i = 0; i < lib.items.length; i++) {
    const item = lib.items[(seq + i) % lib.items.length];
    if (item.batch && done[item.id] !== undefined) continue;
    return { item, index: (seq + i) % lib.items.length };
  }
  return null;
}
function dialogueFor(s, charId) {
  const lib = DIALOGUE_LIBRARY[charId];
  if (!lib) return null;
  const seq = (s.char_dialogue_seq || {})[charId] || 0;
  // ولاء منخفض: حوار خيانة مخصوص يتقدم على الدور العادي.
  if ((s.loyalty || 50) < 35 && ["victor", "zero", "bruno"].includes(charId) && !(s.flags || {})["betrayal_" + charId]) {
    const ch = CHARACTERS.find((x) => x.id === charId);
    return { id: charId + "-betrayal", title: "ولاء بيتهز", from: DIALOGUE_NAMES[charId] || lib.from, scene: lib.scene,
      text: "يا زعيم، الرجالة بتتكلم إن العائلة ما بقتش تقدرنا زي زمان.. وأنا نفسي بدأت أشك. هتثبت لنا إنك لسه زعيمنا؟" + skillStyleLine(s, charId),
      choices: ["أقدركم وأصلح اللي فات", "أوعد بتحسين قريب", "اللي مش عاجبه يمشي"],
      total: lib.items.length, step: (seq % lib.items.length) + 1, betrayal: true, character: charId, name: ch ? ch.name : lib.from };
  }
  const picked = pickDialogueItem(s, charId);
  if (!picked) {
    return { id: charId + "-done", title: "حوارات مكتملة", from: DIALOGUE_NAMES[charId] || lib.from,
      scene: lib.scene, text: "خلصت حواراتي الحالية يا زعيم، والدفعة الجاية في الطريق.",
      choices: [], total: lib.items.length, step: lib.items.length, completed: true, character: charId };
  }
  const item = picked.item;
  return { id: item.id, title: item.title, from: item.from || DIALOGUE_NAMES[charId] || lib.from, scene: item.scene || lib.scene, text: item.text + skillStyleLine(s, charId),
    choices: item.choices, total: lib.items.length, step: picked.index + 1, character: charId };
}
function dialogueEffect(s, charId, choice) {
  const view = dialogueFor(s, charId);
  if (!view) return null;
  if (view.betrayal) {
    const effs = [
      { prestige: 3, heat: -2, money: -800, loyalty: 8, boss: "أقدركم وأصلح اللي فات، العائلة ما بتسيبش رجالتها.", reply: "كلامك رجع لنا الروح يا زعيم، إحنا معاك للآخر.", msg: "ولاء بيتهز: هيبة +3، حرارة -2، دخل -800، ولاء +8" },
      { prestige: 1, heat: 0, money: 0, loyalty: 3, boss: "أوعد بتحسين قريب، اصبروا عليا.", reply: "هنصبر يا زعيم.. بس الوعد دين.", msg: "ولاء بيتهز: هيبة +1، ولاء +3" },
      { prestige: -3, heat: 4, money: 0, loyalty: -8, boss: "اللي مش عاجبه يمشي، الباب مفتوح.", reply: "سمعناك يا زعيم.. واللي هيمشي مش هيرجع.", msg: "ولاء بيتهز: هيبة -3، حرارة +4، ولاء -8" },
    ];
    const eff = { ...effs[choice] }; eff.power = decisionPowerDelta(eff); return { view, eff: applySkillToDialogue(s, charId, eff, choice) };
  }
  if (view.completed) return null;
  const picked = pickDialogueItem(s, charId);
  if (!picked) return null;
  const item = picked.item;
  const eff = { ...item.effects[choice] }; if (typeof eff.power !== "number") eff.power = decisionPowerDelta(eff);
  // روابط هندسية: درع قانوني من المحامي يهدي حرارة الضابط والقاضي،
  // وولاء السوق يزود دخل حوارات الميناء والسوق، ومسح التسجيلات يهدي الحرارة.
  const flags = s.flags || {};
  if (flags.legal_shield && ["diego", "volkov"].includes(charId) && choice === 0) { eff.heat -= 3; eff.msg += " (الدرع القانوني من المحامي هدّى الحرارة -3)"; }
  if (flags.market_loyal && ["fini", "bruno", "giuseppe"].includes(charId) && choice === 0) { eff.money += 500; eff.msg += " (ولاء السوق زوّد الدخل +500)"; }
  if (flags.records_wiped && charId === "diego" && choice === 0) { eff.heat -= 4; eff.msg += " (التسجيلات الممسوحة هدّت الحرارة -4)"; }
  if (flags.traitor_watched && ["wise", "vivian"].includes(charId) && choice === 0) { eff.loyalty += 2; eff.msg += " (مراقبة الخائن زوّدت الولاء +2)"; }
  return { view, eff: applySkillToDialogue(s, charId, eff, choice) };
}



// تحديات الهيبة بقرار محمد: كل ما الهيبة تزيد تكبر تحديات المنافسين
// والسوق الشعبي وأصحاب الإتاوات، ولو نزلت وقربت من الحد الأدنى 10
// تتجرأ شخصيات وتتحدى الزعيم. القرار الصح يرفع الهيبة والخطأ ينزلها
// بنسب صغيرة مترنحة، ولا نزول تلقائي مع الوقت.
const PRESTIGE_MIN = 10;
const PRESTIGE_MAX = 100;
const CHALLENGE_COOLDOWN_SECONDS = 1800;
const CHALLENGES = {
  high: [
    { id: "rival-alliance", title: "تحالف منافسين", from: "دون سيلفانو", text: "هيبتك عليت يا زعيم، فالمنافسين اتجمعوا ضدك وبيطالبوا بحي من أحيائك. ترد إزاي؟",
      choices: ["أواجههم بحزم محسوب", "أفاوضهم من قوة", "أسيبهم دلوقتي"],
      effects: [
        { prestige: 5, heat: 6, loyalty: 3, msg: "واجهت التحالف بحزم، تراجعوا وهيبتك وصلت للقمة، بس حرارة الشرطة زادت شوية" },
        { prestige: 3, money: 1500, loyalty: 2, msg: "فاوضت من قوة، خدت تعويض واحترامهم وهيبتك زادت" },
        { prestige: -3, loyalty: -3, msg: "سيبت التحدي، المنافسين اتجرأوا وهيبتك نزلت" }] },
    { id: "market-union", title: "أهل السوق الشعبي", from: "جوزيبي صاحب المحل", text: "أصحاب محلات السوق اتجمعوا يا زعيم: الإتاوة تقيلة وعاوزين حماية حقيقية قصادها. قرارك؟",
      choices: ["أخفف الإتاوة وأزود الحماية", "أثبت الإتاوة وأحسم", "أتجاهلهم"],
      effects: [
        { prestige: 3, money: -800, loyalty: 4, msg: "خففت وزودت الحماية، السوق بقى في ضهرك وهيبتك زادت" },
        { prestige: 2, money: 1200, heat: 3, msg: "حسمت وثبت الإتاوة، الدخل زاد وهيبتك ثبتت بس التوتر علي" },
        { prestige: -2, money: -1000, loyalty: -2, msg: "تجاهلتهم فامتنعوا عن الدفع، الدخل والهيبة نزلوا" }] },
    { id: "police-campaign", title: "حملة الشرطة", from: "الضابط دييجو", text: "اسمك بقى كبير يا زعيم، والشرطة مجهزة حملة على أحيائك. نهدي ولا نواجه؟",
      choices: ["نهدي ونخفي الأثر", "نواجه قانونيًا بالمحامي", "نتحدى الحملة علنًا"],
      effects: [
        { prestige: 2, heat: -12, msg: "هديت اللعب ومسحت الأثر، الحملة عدت وهيبتك محفوظة" },
        { prestige: 3, money: -2000, heat: -8, msg: "المحامي وقف الحملة قانونيًا، هيبتك زادت والحرارة نزلت" },
        { prestige: -3, heat: 15, loyalty: -2, msg: "التحدي العلني ولع الحرارة، والهيبة نزلت قدام المدينة" }] },
  ],
  mid: [
    { id: "rival-threat", title: "رسالة منافس", from: "المدام ريناتا", text: "منافسة بعتت تهديد: يا شراكة في الكازينو يا حرب باردة. ترد إزاي يا زعيم؟",
      choices: ["أرفض باحترام وحزم", "أفاوض على نسبة صغيرة", "ما أردش"],
      effects: [
        { prestige: 3, heat: 3, msg: "رفضت بحزم، احترمتك وهيبتك زادت" },
        { prestige: 2, money: 1000, msg: "تفاوض ذكي جاب دخل وهيبة" },
        { prestige: -2, loyalty: -2, msg: "سكوتك اتفهم ضعف، الهيبة نزلت" }] },
    { id: "market-discount", title: "إتاوة السوق", from: "جوزيبي صاحب المحل", text: "أصحاب المحلات بيطلبوا تخفيض إتاوة الشهر ده عشان السوق نايم. قرارك يا زعيم؟",
      choices: ["أخفف الشهر ده بس", "أثبت وأطمنهم بالحماية", "أزود الإتاوة"],
      effects: [
        { prestige: 2, money: -500, loyalty: 3, msg: "التخفيف كسبك ولاء السوق وهيبتك زادت" },
        { prestige: 2, money: 800, msg: "ثبت الإتاوة وطمنتهم، الدخل والهيبة زادوا" },
        { prestige: -2, money: 600, heat: 4, msg: "الزيادة جابت فلوس بس الناس زعلت وهيبتك نزلت" }] },
    { id: "tribute-late", title: "إتاوة متأخرة", from: "فيني", text: "محل كبير مأخر الإتاوة وبيختبر ردك يا زعيم. نبعث مين؟",
      choices: ["أبعث فيني يتكلم بهدوء", "أروح بنفسي", "أسيبه لبعدين"],
      effects: [
        { prestige: 2, money: 900, msg: "فيني حسمها بهدوء، الإتاوة وصلت وهيبتك زادت" },
        { prestige: 3, money: 900, heat: 2, msg: "حضورك بنفسك خوفهم ودفعوا، هيبتك عليت" },
        { prestige: -1, money: -600, msg: "التأجيل شجع غيره، الهيبة والدخل نزلوا شوية" }] },
  ],
  low: [
    { id: "shop-refusal", title: "محل يتجرأ", from: "جوزيبي صاحب المحل", text: "صاحب محل رفض يدفع وقال قدام الناس: الزعيم ضعف. ترد إزاي يا زعيم؟",
      choices: ["أرد بحزم محسوب", "أتفاوض وأكسبه", "أسيب التحدي"],
      effects: [
        { prestige: 3, money: 700, heat: 3, msg: "ردك الحاسم رجع هيبتك، دفع واحترمك" },
        { prestige: 2, loyalty: 3, msg: "كسبته بالعقل، رجع يدفع وهيبتك زادت" },
        { prestige: -2, loyalty: -3, msg: "ترك التحدي جرأ غيره، هيبتك نزلت" }] },
    { id: "guard-defiance", title: "حارس يتحدى", from: "برونو كوستا", text: "حارس اتأخر وتحدى الأوامر قدام الرجالة يا زعيم. قرارك؟",
      choices: ["أحاسبه بعدل وحزم", "أديله فرصة أخيرة", "أتغاضى"],
      effects: [
        { prestige: 2, loyalty: 2, msg: "الحساب العادل ثبت هيبتك وولاء الرجالة" },
        { prestige: 1, loyalty: 3, msg: "الفرصة الأخيرة كسبت ولاءه وهيبتك زادت شوية" },
        { prestige: -2, loyalty: -3, msg: "التغاضي فتح باب التحدي، الهيبة نزلت" }] },
    { id: "rival-takes-shop", title: "منافس ياخد محل", from: "فيكتور الذئب", text: "منافس صغير خد محل من منطقتك مستغل نزول هيبتك يا زعيم. نتحرك؟",
      choices: ["نسترجع المحل بخطة", "نتفاوض على تعويض", "نسيبه"],
      effects: [
        { prestige: 3, money: 800, heat: 5, msg: "استرجعت المحل بخطة، هيبتك رجعت والحرارة زادت شوية" },
        { prestige: 2, money: 1200, msg: "التعويض حفظ ماء وجهك وهيبتك زادت" },
        { prestige: -3, loyalty: -3, msg: "ترك المحل جرأ المنافسين، هيبتك نزلت" }] },
  ],
};
function prestigeTier(prestige) {
  return prestige >= 61 ? "high" : prestige >= 31 ? "mid" : "low";
}
function challengeFor(s, prestige, nowSec) {
  const tier = prestigeTier(prestige);
  const list = CHALLENGES[tier];
  const seq = (s.challenge_seq || 0);
  const ch = list[seq % list.length];
  const nextAt = s.challenge_next_at || 0;
  const wait = Math.max(0, nextAt - nowSec);
  return {
    id: ch.id, tier, title: ch.title, from: ch.from, text: ch.text,
    choices: ch.choices, available: wait === 0, next_in_seconds: wait,
    prestige_min: PRESTIGE_MIN, prestige_max: PRESTIGE_MAX,
  };
}
function clampPrestige(v) {
  const n = finiteNumber(v);
  return n === null ? PRESTIGE_MIN
    : Math.max(PRESTIGE_MIN, Math.min(PRESTIGE_MAX, Math.floor(n)));
}

// تقديم على وظيفة بقبول/رفض: كل فترة متقدم جديد لكل دور، بكارت فيه
// الاسم والجنسية والصفات والمهارة والولاء ومرتب التعيين. القبول يضيفه
// للقوات ويكلف مرتبًا ويؤثر هيبة وولاء، والرفض له نتيجة في الولاء
// والهيبة. المتقدمون أجانب بجنسيات فقط، من غير أعلام دول، وكلهم في
// مدينة اللعبة الواحدة.
const APPLICANT_COOLDOWN_SECONDS = 600;
const APPLICANT_ROLES = [
  { id: "guard", label: "الحراس", title: "حارس", building: "palace", cost: 300, prestige: 1, pool: [
    { name: "ماركو روسي", nationality: "إيطالي", traits: "حارس بوابات سابق، عينه ما بتنامش وولاؤه للعيلة قبل أي حد.", skill: 82, loyalty: 88, face: [1, 1] },
    { name: "دييجو فرنانديز", nationality: "إسباني", traits: "قوي وهادئ، اشتغل حراسة شخصية لرجال أعمال سنين.", skill: 78, loyalty: 74, face: [1, 3] },
    { name: "تياجو سيلفا", nationality: "برتغالي", traits: "سريع البديهة، يعرف كل مداخل ومخارج الحي.", skill: 75, loyalty: 81, face: [2, 0] },
    { name: "إيفان بتروف", nationality: "روسي", traits: "ضخم وصامت، حضوره لوحده يخوّف أي حد يقرب من السور.", skill: 86, loyalty: 69, face: [1, 0] } ] },
  { id: "sniper", label: "القناصة", title: "قناص", building: "range", cost: 600, prestige: 2, pool: [
    { name: "لوسيا فيراري", nationality: "إيطالية", traits: "قناصة دقيقة، تصيب الهدف من أول طلقة وما بتتهزش.", skill: 91, loyalty: 79, face: [2, 1] },
    { name: "كارمن رويز", nationality: "إسبانية", traits: "صبورة وخفية، تقعد ساعات فوق السطح من غير ما حد يحس بيها.", skill: 88, loyalty: 84, face: [1, 4] },
    { name: "إينيس كوستا", nationality: "برتغالية", traits: "عين صقر ويد ثابتة، خبرة ميدان طويلة.", skill: 85, loyalty: 72, face: [2, 3] },
    { name: "أولغا سميرنوفا", nationality: "روسية", traits: "باردة الأعصاب، لا تخطئ ولا تتردد.", skill: 94, loyalty: 66, face: [2, 1] } ] },
  { id: "port_guard", label: "حراس الميناء", title: "حارس ميناء", building: "port", cost: 350, prestige: 1, pool: [
    { name: "جوزيبي رومانو", nationality: "إيطالي", traits: "ابن الميناء، يعرف كل رصيف وحاوية ومواعيد السفن.", skill: 80, loyalty: 86, face: [1, 0] },
    { name: "رافائيل أورتيز", nationality: "إسباني", traits: "يقظ في الورديات الليلية، ما تعديش منه شحنة غريبة.", skill: 77, loyalty: 78, face: [1, 1] },
    { name: "جواو بيريرا", nationality: "برتغالي", traits: "بحار سابق، يقرأ البحر والجو قبل ما يتحركوا.", skill: 74, loyalty: 83, face: [2, 0] },
    { name: "دميتري كوزلوف", nationality: "روسي", traits: "صارم في التفتيش، ما يعرفش المجاملة على الرصيف.", skill: 84, loyalty: 70, face: [1, 3] } ] },
  { id: "comms", label: "مشغلو الاتصالات", title: "مشغل اتصالات", building: "tower", cost: 400, prestige: 1, pool: [
    { name: "صوفيا بيانكي", nationality: "إيطالية", traits: "سريعة في فك الشفرات وترتيب قنوات الاتصال السرية.", skill: 83, loyalty: 82, face: [2, 3] },
    { name: "إيلينا غارسيا", nationality: "إسبانية", traits: "ذاكرة حديدية، تحفظ كل الترددات والأكواد.", skill: 79, loyalty: 87, face: [1, 4] },
    { name: "بياتريس ألميدا", nationality: "برتغالية", traits: "هادئة تحت الضغط، تدير عشر مكالمات في نفس اللحظة.", skill: 81, loyalty: 76, face: [2, 1] },
    { name: "ناتاليا إيفانوفا", nationality: "روسية", traits: "خبيرة أجهزة تنصت، تسمع الهمس قبل ما يوصل.", skill: 89, loyalty: 68, face: [2, 3] } ] },
  { id: "hacker", label: "هاكر مساعد", title: "هاكر", building: "tower", cost: 800, prestige: 2, pool: [
    { name: "أليساندرو فيتالي", nationality: "إيطالي", traits: "يخترق أي نظام ويختفي من غير أثر، زيرو نفسه هيحترمه.", skill: 92, loyalty: 73, face: [2, 2] },
    { name: "بابلو مورينو", nationality: "إسباني", traits: "سريع في كسر كلمات السر وفتح الكاميرات المقفولة.", skill: 87, loyalty: 80, face: [2, 0] },
    { name: "رودريغو سانتوس", nationality: "برتغالي", traits: "يمسح التسجيلات ويزرع أدلة مضللة في دقائق.", skill: 85, loyalty: 77, face: [1, 1] },
    { name: "كيريل سوكولوف", nationality: "روسي", traits: "عبقري شبكات، يوقف مدينة كاملة بزر واحد.", skill: 95, loyalty: 64, face: [2, 2] } ] },
];

// سلسلة مهام الفصول v3.26: فصل أول كامل (10 مهام) وبداية الفصل الثاني
// (7 مهام)، مرتبطة بشخصيات ومبانٍ وقرارات وحوارات. كل مهمة هدف واضح
// وتقدم محسوب من حالة اللاعب الفعلية ومكافأة حسب المرحلة، والانتقال
// للي بعدها فوري بعد استلام المكافأة. المهام الثلاث الأولى بنفس
// معرّفاتها ومكافآتها حفاظًا على تقدم اللاعبين الحاليين.
const CHAPTER_INFO = {
  1: { title: "الفصل الأول: العودة", goal: "استولِ على مجمع الدراجين واثبت إن المدينة ليها زعيم جديد" },
  2: { title: "الفصل الثاني: السيطرة", goal: "سيطر على الكازينو والبنك والميناء وخلّي فلوس المدينة تعدي عليك" },
};
const CHAPTER_MISSIONS = [
  { id: "palace2", chapter: 1, stage: 1, difficulty: "سهلة", type: "building", target: 2,
    title: "طوّر قصر زعيم المافيا لمستوى 2", building: "palace", char: "فيفيان كروس",
    desc: "فيفيان جهزت مكتبك يا زعيم، بس القصر لازم يكبر عشان المدينة تحس إنك رجعت.",
    reward: { money: 800, gems: 2, prestige: 1 } },
  { id: "train20", chapter: 1, stage: 2, difficulty: "متوسطة", type: "troops", target: 20,
    title: "درّب 20 فردًا من الدراجين أو المرتزقة", building: "bikers", char: "روكو",
    desc: "روكو بيقول الشوارع ما بتحترمش غير اللي معاه رجالة. جمّع أول عشرين.",
    reward: { money: 1600, gems: 4, prestige: 2 } },
  { id: "takeover", chapter: 1, stage: 3, difficulty: "رئيسية صعبة", type: "takeover", target: 1, main: true,
    title: "الاستيلاء على مجمع الدراجين", building: "bikers", char: "روكو",
    desc: "مجمع الدراجين مفتاح الشوارع. روح لروكو بنفسك واختار: تفاوض ولا تهديد ولا شراء.",
    reward: { money: 3200, gems: 8, prestige: 3 } },
  { id: "listen_family", chapter: 1, stage: 4, difficulty: "سهلة", type: "dialogues", target: 3,
    title: "اسمع العائلة: أكمل 3 حوارات مع شخصياتك", building: "training", char: "فيفيان كروس",
    desc: "بعد الاستيلاء، العائلة عاوزة تحس إن الزعيم بيسمعها. افتح كروت الشخصيات وحاور 3 منهم.",
    reward: { money: 2000, gems: 5, prestige: 2 } },
  { id: "first_item", chapter: 1, stage: 5, difficulty: "متوسطة", type: "items", target: 1, dest: "shop",
    title: "هيبة الزعيم: امتلك أول مقتنى من المتجر", building: "palace", char: "الزعيم دون أدريان",
    desc: "الزعيم الكبير بيبان من مقتنياته. اشتري أي مقتنى من المتجر وارفع هيبتك.",
    reward: { money: 2400, gems: 6, prestige: 2 } },
  { id: "gate_guards", chapter: 1, stage: 6, difficulty: "متوسطة", type: "hired", target: 2,
    title: "حراسة البوابة: وظّف فردين من المتقدمين", building: "palace", char: "برونو كوستا",
    desc: "برونو محتاج رجالة على البوابة والمباني. اقبل طلبَي توظيف من المتقدمين.",
    reward: { money: 2800, gems: 7, prestige: 2 } },
  { id: "hospital2", chapter: 1, stage: 7, difficulty: "متوسطة", type: "building", target: 2,
    title: "مستشفى العائلة: طوّر المستشفى لمستوى 2", building: "hospital", char: "الدكتورة صوفيا",
    desc: "صوفيا وكلارا بيعالجوا رجالتك بإمكانيات بسيطة. كبّر المستشفى عشان محدش يقع.",
    reward: { money: 3200, gems: 8, prestige: 2 } },
  { id: "tower2", chapter: 1, stage: 8, difficulty: "متوسطة", type: "building", target: 2,
    title: "عيون على المدينة: طوّر برج الاتصالات لمستوى 2", building: "tower", char: "زيرو",
    desc: "زيرو عاوز أجهزة أقوى يسمع بيها المدينة كلها قبل ما الشرطة تتحرك.",
    reward: { money: 3600, gems: 9, prestige: 2 } },
  { id: "army40", chapter: 1, stage: 9, difficulty: "صعبة", type: "troops", target: 40,
    title: "جيش العائلة: امتلك 40 فردًا من القوات", building: "mercenaries", char: "فيكتور الذئب",
    desc: "فيكتور بيجهز جيشك الخاص. وصّل قواتك لأربعين فرد قبل مجلس العائلة.",
    reward: { money: 4500, gems: 12, prestige: 3 } },
  { id: "council1", chapter: 1, stage: 10, difficulty: "رئيسية صعبة", type: "decision", target: 1, main: true,
    title: "مجلس العائلة الأول: احسم اتجاه المدينة", building: "palace", char: "الحكيم",
    desc: "الحكيم جمع كبار العائلة في القصر. قرارك الليلة هيحدد شكل سيطرتك على المدينة.",
    reward: { money: 6000, gems: 15, prestige: 3 } },
  { id: "casino2", chapter: 2, stage: 1, difficulty: "متوسطة", type: "building", target: 2,
    title: "ليالي الكازينو: طوّر الكازينو لمستوى 2", building: "casino", char: "فاليريا",
    desc: "فاليريا بتقول الكازينو منجم دهب لو كبر. كبّره وخلي فلوس المدينة تعدي عليك.",
    reward: { money: 5000, gems: 12, prestige: 2 } },
  { id: "bank2", chapter: 2, stage: 2, difficulty: "متوسطة", type: "building", target: 2,
    title: "خزنة العائلة: طوّر البنك لمستوى 2", building: "bank", char: "ماركو",
    desc: "ماركو عاوز خزنة تليق بفلوس العائلة واجتماعات سرية ما يسمعهاش حد.",
    reward: { money: 5500, gems: 13, prestige: 2 } },
  { id: "port2", chapter: 2, stage: 3, difficulty: "متوسطة", type: "building", target: 2,
    title: "بوابة البحر: طوّر الميناء لمستوى 2", building: "port", char: "فيني",
    desc: "فيني ماسك الميناء، وكل شحنة بتعدي لازم تعرف إن الزعيم الجديد وصل.",
    reward: { money: 6000, gems: 14, prestige: 2 } },
  { id: "items2", chapter: 2, stage: 4, difficulty: "صعبة", type: "items", target: 2, dest: "shop",
    title: "مقتنيات الملوك: امتلك مقتنيين", building: "casino", char: "المدام ريناتا",
    desc: "ريناتا بتقول الهيبة بتتشاف قبل ما تتسمع. زوّد مقتنياتك لاتنين.",
    reward: { money: 7000, gems: 16, prestige: 3 } },
  { id: "dialogues8", chapter: 2, stage: 5, difficulty: "صعبة", type: "dialogues", target: 8,
    title: "ولاء العائلة: أكمل 8 حوارات مع شخصياتك", building: "training", char: "فيفيان كروس",
    desc: "السيطرة مش مباني بس، السيطرة ناس. قرّب من عائلتك وكمل 8 حوارات.",
    reward: { money: 7500, gems: 18, prestige: 3 } },
  { id: "army70", chapter: 2, stage: 6, difficulty: "صعبة", type: "troops", target: 70,
    title: "قوة لا تُقهر: امتلك 70 فردًا من القوات", building: "mercenaries", char: "فيكتور الذئب",
    desc: "فيكتور بيبني جيش يخلي أي منافس يفكر ألف مرة قبل ما يقرب من حدودك.",
    reward: { money: 9000, gems: 22, prestige: 3 } },
  { id: "port_deal", chapter: 2, stage: 7, difficulty: "رئيسية صعبة", type: "decision", target: 1, main: true,
    title: "صفقة الميناء الكبرى: احسم مصير الشحنة", building: "port", char: "فيني",
    desc: "شحنة ضخمة وصلت الميناء وفيني مستني قرارك: شراكة ولا سيطرة كاملة ولا تمرير هادي.",
    reward: { money: 12000, gems: 30, prestige: 3 } },
];
// نتائج مهام القرار السينمائية: النتيجة مبهمة قبل الاختيار كالعادة.
const DECISION_MISSIONS = {
  council1: { from: "الحكيم", outcomes: [
    { prestige: 4, loyalty: 4, money: 1500, heat: -4, power: 2,
      boss: "هنحكم بالعدل بين الأحياء.. اللي يلتزم بحمايتنا يكسب، واللي يخون يدفع التمن.",
      reply: "كلام زعيم يعيش طويلًا يا ابني.. العائلة كلها وراك.",
      msg: "مجلس العائلة: حكم عادل — هيبة +4، ولاء +4، حرارة -4" },
    { prestige: 5, loyalty: -2, money: 3000, heat: 4, power: 3,
      boss: "المدينة دي بتاعتي.. الإتاوة تزيد، واللي يعترض يواجهني بنفسه.",
      reply: "قبضة حديد يا زعيم.. الشوارع هتسمع الكلام، بس هتخاف.",
      msg: "مجلس العائلة: قبضة حديد — هيبة +5، قوة +3، حرارة +4" },
    { prestige: 3, loyalty: 5, money: -2000, heat: -6, power: 1, gems: 6,
      boss: "هنوزع مكافآت على رجالتنا الأول.. العائلة الشبعانة ما بتخونش.",
      reply: "كرم الزعماء يا ابني.. الولاء ده أغلى من أي سلاح.",
      msg: "مجلس العائلة: كرم الزعيم — ولاء +5، هيبة +3، جواهر +6" } ] },
  port_deal: { from: "فيني", outcomes: [
    { prestige: 4, loyalty: 3, money: 6000, heat: 3, power: 2,
      boss: "هنشارك أصحاب الشحنة بالنص.. هما يكسبوا واحنا نكسب والميناء يفضل هادي.",
      reply: "صفقة نضيفة يا زعيم.. الشحنة عدت والفلوس دخلت.",
      msg: "صفقة الميناء: شراكة — دخل +6,000، هيبة +4" },
    { prestige: 6, loyalty: 0, money: 10000, heat: 10, power: 4,
      boss: "الشحنة دي كلها بتاعتي.. اللي عاوز يعدي من مينائي يدفع تمنه كامل.",
      reply: "سيطرة كاملة يا زعيم.. بس الشرطة سمعت اسمك الليلة.",
      msg: "صفقة الميناء: سيطرة كاملة — دخل +10,000، هيبة +6، حرارة +10" },
    { prestige: 3, loyalty: 2, money: 3000, heat: -8, power: 1, gems: 10,
      boss: "عدّي الشحنة في هدوء من غير ما حد يحس.. الربح الهادي يعيش أطول.",
      reply: "ولا حد حس بحاجة يا زعيم.. شغل نضيف من أوله لآخره.",
      msg: "صفقة الميناء: تمرير هادي — حرارة -8، جواهر +10، هيبة +3" } ] },
};
// نظام مهمات مستمر بعد مهام الفصول: ترتيب مدمج بين أهمية المبنى
// وتأثيره على القرار (هيبة/قوة/ولاء/حرارة/دخل) وحاجة اللاعب الحالية
// ومستواه وأضعف مبنى، مع تناوب عادل يضمن دخول كل مبنى مفتوح وعدم
// نسيانه. القصر والمستشفى والبنك والدراجون والمرتزقة في القمة.
const BUILDING_MISSION_META = {
  palace:{importance:100,char:"فيفيان كروس",impact:{prestige:10,power:6,loyalty:8,heat:4,income:6},linked:"اجتماع العائلة في القصر"},
  hospital:{importance:96,char:"الدكتورة صوفيا",impact:{prestige:7,power:5,loyalty:10,heat:3,income:3},linked:"قافلة علاج لرجالة العائلة"},
  bank:{importance:93,char:"ماركو",impact:{prestige:8,power:4,loyalty:5,heat:6,income:10},linked:"تسوية حسابات البنك"},
  bikers:{importance:91,char:"روكو",impact:{prestige:8,power:10,loyalty:7,heat:5,income:5},linked:"جولة دراجين في شوارع المدينة"},
  mercenaries:{importance:90,char:"فيكتور الذئب",impact:{prestige:8,power:10,loyalty:6,heat:5,income:6},linked:"عملية مرتزقة سرية"},
  casino:{importance:84,char:"فاليريا",impact:{prestige:9,power:3,loyalty:4,heat:4,income:10},linked:"ليلة كازينو خاصة"},
  port:{importance:82,char:"فيني",impact:{prestige:8,power:6,loyalty:5,heat:6,income:9},linked:"تفتيش شحنة الميناء"},
  tower:{importance:80,char:"زيرو",impact:{prestige:6,power:8,loyalty:4,heat:10,income:5},linked:"اختراق شبكة المنافسين"},
  training:{importance:78,char:"فيفيان كروس",impact:{prestige:7,power:5,loyalty:10,heat:3,income:4},linked:"اجتماع منزل العائلة"},
  range:{importance:76,char:"أناستازيا",impact:{prestige:6,power:9,loyalty:5,heat:3,income:4},linked:"مراقبة قناصة من فوق الأسطح"},
  garage:{importance:74,char:"كايرو",impact:{prestige:5,power:7,loyalty:5,heat:8,income:4},linked:"توصيلة سرية بلا أثر"},
  police:{importance:72,char:"الضابط دييجو",impact:{prestige:6,power:5,loyalty:4,heat:10,income:1},linked:"تحذير قبل حملة الشرطة"},
  court:{importance:70,char:"القاضي فولكوف",impact:{prestige:8,power:4,loyalty:5,heat:9,income:2},linked:"جلسة محاكمة رجالة العائلة"},
  weapons:{importance:68,char:"تاجر السلاح",impact:{prestige:6,power:10,loyalty:4,heat:6,income:5},linked:"تأمين شحنة معدات للعائلة"},
  training_center:{importance:66,char:"فيكتور الذئب",impact:{prestige:6,power:9,loyalty:6,heat:3,income:3},linked:"تدريب قتالي للعائلة"},
  safehouse:{importance:64,char:"جابرييل",impact:{prestige:6,power:5,loyalty:7,heat:10,income:2},linked:"اجتماع سري لتبادل معلومات المدينة"},
  workshop:{importance:62,char:"كايرو",impact:{prestige:5,power:7,loyalty:4,heat:4,income:6},linked:"تجهيز عربيات الهروب"},
  market:{importance:60,char:"جوزيبي صاحب المحل",impact:{prestige:6,power:3,loyalty:7,heat:3,income:9},linked:"حماية محلات السوق الشعبي"},
  fuel:{importance:58,char:"برونو كوستا",impact:{prestige:5,power:6,loyalty:4,heat:4,income:8},linked:"تأمين وقود عربيات العائلة"},
  heliport:{importance:56,char:"كايرو",impact:{prestige:8,power:7,loyalty:4,heat:6,income:5},linked:"رحلة سرية فوق المدينة"},
  residence:{importance:54,char:"كلارا مينديز",impact:{prestige:5,power:3,loyalty:9,heat:2,income:4},linked:"رعاية أهل العائلة في المسكن"},
  power:{importance:52,char:"زيرو",impact:{prestige:5,power:7,loyalty:4,heat:5,income:7},linked:"تأمين كهرباء أحياء العائلة"},
  prison:{importance:50,char:"المحامي أليخاندرو",impact:{prestige:6,power:5,loyalty:7,heat:8,income:2},linked:"إخراج رجالة العائلة بالقانون"},
  station:{importance:48,char:"فيني",impact:{prestige:6,power:5,loyalty:4,heat:5,income:8},linked:"تأمين شحنة محطة القطار"},
};
function missionContext(s, ctx) {
  ctx = ctx && typeof ctx === "object" ? ctx : {};
  const xp = finiteNumber(s.xp);
  const level = normalizePlayerLevel(ctx.level ?? (xp === null ? 1 : levelFromXp(Math.max(0, xp))));
  return {
    level,
    prestige: clampPrestige(ctx.prestige == null ? 50 : ctx.prestige),
    power: clampPower(ctx.power == null ? powerForState(s) : ctx.power),
    loyalty: safeInteger(ctx.loyalty ?? s.loyalty, 50, 0, 100),
    heat: safeInteger(ctx.heat, 0, 0, 100),
    money: safeInteger(ctx.money, 0, 0, null),
    income: incomeRatePerHour(s),
  };
}
function buildingMissionCandidates(s, ctx, sim) {
  const c = missionContext(s, ctx);
  const rawLevels = sim && sim.levels ? sim.levels : (s.buildings || {});
  const levels = Object.fromEntries(BUILDINGS.map((b) => [b.id, normalizeBuildingLevel(rawLevels[b.id])]));
  const rawCounts = sim && sim.counts ? sim.counts : ((s.chapter || {}).building_mission_counts || {});
  const rawLast = sim && sim.last ? sim.last : ((s.chapter || {}).building_mission_last || {});
  const counts = Object.fromEntries(BUILDINGS.map((b) => [b.id, safeInteger(rawCounts[b.id], 0, 0, null)]));
  const last = Object.fromEntries(BUILDINGS.map((b) => [b.id, safeInteger(rawLast[b.id], 0, 0, null)]));
  const seq = safeInteger(sim && sim.seq != null ? sim.seq : ((s.chapter || {}).generated_seq || 0) + 1, 1, 1, null);
  const rotationIndex = safeInteger(sim && sim.rotation_index != null ? sim.rotation_index
    : (s.chapter || {}).building_mission_rotation_index, 0, 0, null) % BUILDINGS.length;
  const eligible = BUILDINGS.filter((b) =>
    buildingMissionReady(b, c.level, levels[b.id]) && BUILDING_MISSION_META[b.id]);
  if (!eligible.length) return [];
  const avg = eligible.reduce((n,b)=>n+levels[b.id],0) / eligible.length;
  const maxLvl = Math.max(...eligible.map((b)=>levels[b.id]));
  const needs = {
    prestige: (100 - c.prestige) / 90,
    power: (100 - c.power) / 90,
    loyalty: (100 - c.loyalty) / 100,
    heat: c.heat / 100,
    income: Math.max(0, Math.min(1, 1 - c.money / 50000)) * 0.7 + Math.max(0, Math.min(1, 1 - c.income / 6000)) * 0.3,
  };
  return eligible.map((b) => {
    const meta = BUILDING_MISSION_META[b.id];
    const lvl = levels[b.id];
    const impactRaw = meta.impact.prestige*needs.prestige + meta.impact.power*needs.power +
      meta.impact.loyalty*needs.loyalty + meta.impact.heat*needs.heat + meta.impact.income*needs.income;
    const decisionImpact = Math.round(impactRaw * 4 * 10) / 10;
    const weakest = Math.round(((maxLvl - lvl) * 9 + Math.max(0, avg - lvl) * 7) * 10) / 10;
    const catalogIndex = BUILDINGS.findIndex((x) => x.id === b.id);
    const rotationDistance = (catalogIndex - rotationIndex + BUILDINGS.length) % BUILDINGS.length;
    const age = Math.max(0, seq - last[b.id]);
    const rotation = Math.min(90, age * 7) + (counts[b.id] === 0 ? 35 : 0);
    const levelFit = b.locked_until && c.level - b.locked_until <= 2 ? 18 : 0;
    const total = Math.round((meta.importance + decisionImpact + weakest + rotation + levelFit) * 10) / 10;
    return { building:b, meta, level:lvl, target:lvl+1, age, counts:counts[b.id],
      catalog_index:catalogIndex, rotation_distance:rotationDistance,
      ranking:{ importance:meta.importance, decision_impact:decisionImpact, weakest, rotation,
        rotation_index:rotationIndex, rotation_distance:rotationDistance,
        level_fit:levelFit, total, needs:{...needs}, impact:{...meta.impact} } };
  }).sort((a,b)=>a.level-b.level || a.rotation_distance-b.rotation_distance ||
    a.counts-b.counts || a.catalog_index-b.catalog_index);
}
function chooseBuildingMission(s, ctx, sim) {
  const candidates = buildingMissionCandidates(s, ctx, sim);
  if (!candidates.length) return null; // انتظار مناسب: لا مؤهل حاليًا
  // أضعف مؤهل أولًا؛ التعادل بمؤشر التناوب المحفوظ ثم العداد ثم الكتالوج.
  // لا عشوائية، والمبنى الجديد غير الأضعف لا يسرق الدور.
  return candidates[0];
}
function generatedMissionReward(buildingInput, targetInput) {
  const building = resolveBuilding(buildingInput);
  const meta = building ? BUILDING_MISSION_META[building.id] || { importance: 50 } : { importance: 50 };
  const target = safeInteger(targetInput, 2, 2, building ? buildingMaxLevel(building) : 10);
  return {
    money: Math.round((1200 + meta.importance * 35 + target * 650) / 100) * 100,
    gems: Math.max(4, Math.round(meta.importance / 8) + target),
    prestige: target % 3 === 0 ? 3 : 2,
  };
}
const LINKED_COUNTERS = new Set(["dispatch_claims", "char_missions_total", "scenario_total"]);
function linkedCounterValue(s, counter) {
  if (counter === "dispatch_claims") return safeInteger((s.counters || {}).dispatch_claims, 0, 0, null);
  if (counter === "scenario_total") return safeInteger(s.scenario, 0, 0, null);
  return safeInteger((s.counters || {}).char_missions_total, 0, 0, null);
}
function linkedMissionProgress(s, stored) {
  if (!stored || !LINKED_COUNTERS.has(stored.counter)) return 0;
  const baseline = safeInteger(stored.baseline, -1, null, null);
  if (baseline < 0) return 0;
  // baseline أكبر من العداد الحالي لا يكمل المهمة تلقائيًا ولا يحذفها.
  return Math.max(0, Math.min(1, linkedCounterValue(s, stored.counter) - baseline));
}
function linkedMissionReward(buildingInput, levelInput) {
  const building = resolveBuilding(buildingInput);
  const meta = building ? BUILDING_MISSION_META[building.id] || { importance: 50 } : { importance: 50 };
  const level = safeInteger(levelInput, 1, 1, building ? buildingMaxLevel(building) : 10);
  return { money: Math.round((900 + meta.importance * 25 + level * 350) / 100) * 100,
    gems: Math.max(3, Math.round(meta.importance / 10)), prestige: 2 };
}
function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function quarantineChapterItem(s, key, item, reason) {
  s.chapter = isPlainObject(s.chapter) ? s.chapter : {};
  const list = Array.isArray(s.chapter.quarantined_mission_data)
    ? s.chapter.quarantined_mission_data : [];
  let fingerprint;
  try { fingerprint = JSON.stringify([key, reason, item]); } catch { fingerprint = key + ":" + reason; }
  if (!list.some((x) => x && x.fingerprint === fingerprint)) {
    list.push({ key, reason, fingerprint, item: item === undefined ? null : item });
  }
  s.chapter.quarantined_mission_data = list;
}
function canonicalPendingMissionReward(raw) {
  if (!isPlainObject(raw)) return { ok: false, reason: "pending_not_object" };
  const kind = raw.kind;
  if (kind !== "generated" && kind !== "linked") return { ok: false, reason: "pending_kind" };
  const building = resolveBuilding(raw.building);
  // مكافأة قديمة مستحقة قد تخص مبنى صار غير منفذ في الكتالوج الحالي؛
  // المصدر الرسمي وإعادة الحساب يكفيان لحفظها، ولا تُفتح بها مهمة جديدة.
  if (!building || !BUILDING_MISSION_META[building.id])
    return { ok: false, reason: "pending_building" };
  if (!Number.isInteger(raw.seq) || raw.seq < 1) return { ok: false, reason: "pending_seq" };
  const seq = raw.seq;
  const max = buildingMaxLevel(building);
  if (!Number.isInteger(raw.target)) return { ok: false, reason: "pending_target" };
  const target = raw.target;
  if (kind === "generated" && (target < 2 || target > max))
    return { ok: false, reason: "pending_target_range" };
  if (kind === "linked" && (target < 1 || target > max))
    return { ok: false, reason: "pending_target_range" };
  const sourceId = kind === "generated"
    ? "gen-" + seq + "-" + building.id + "-" + target
    : "linked-" + seq + "-" + building.id;
  const pendingId = "pending-" + sourceId;
  if (raw.source_id !== undefined && raw.source_id !== null && raw.source_id !== "" &&
      raw.source_id !== sourceId)
    return { ok: false, reason: "pending_source_mismatch" };
  if (raw.id !== undefined && raw.id !== null && raw.id !== "" &&
      raw.id !== pendingId && raw.id !== sourceId)
    return { ok: false, reason: "pending_id_mismatch" };
  if (!raw.source_id && !raw.id) return { ok: false, reason: "pending_identity_missing" };
  return {
    ok: true,
    pending: {
      id: pendingId,
      source_id: sourceId,
      kind,
      seq,
      building: building.id,
      target,
      title: kind === "generated"
        ? "مكافأة مستحقة عن تطوير " + building.name + " لمستوى " + target
        : "مكافأة مستحقة عن مهمة مرتبطة بـ" + building.name,
      // لا نثق في مكافأة مخزنة: إعادة الحساب من المصدر الرسمي فقط.
      reward: kind === "generated"
        ? generatedMissionReward(building, target)
        : linkedMissionReward(building, target),
    },
  };
}
function sanitizePendingMissionRewards(s) {
  s.chapter = isPlainObject(s.chapter) ? s.chapter : {};
  const rawList = Array.isArray(s.chapter.pending_mission_rewards)
    ? s.chapter.pending_mission_rewards : [];
  const out = [];
  const seenIds = new Set();
  const seenSources = new Set();
  for (const raw of rawList) {
    const checked = canonicalPendingMissionReward(raw);
    if (!checked.ok) {
      quarantineChapterItem(s, "pending_mission_rewards", raw, checked.reason);
      continue;
    }
    const pending = checked.pending;
    if (seenIds.has(pending.id) || seenSources.has(pending.source_id)) {
      quarantineChapterItem(s, "pending_mission_rewards", raw, "pending_duplicate_source");
      continue;
    }
    seenIds.add(pending.id);
    seenSources.add(pending.source_id);
    out.push(pending);
  }
  s.chapter.pending_mission_rewards = out;
  return out;
}
function queuePendingMissionReward(s, pendingInput) {
  sanitizePendingMissionRewards(s);
  const checked = canonicalPendingMissionReward(pendingInput);
  if (!checked.ok) {
    quarantineChapterItem(s, "pending_mission_rewards", pendingInput, checked.reason);
    return false;
  }
  const pending = checked.pending;
  if (s.chapter.pending_mission_rewards.some((x) =>
      x.id === pending.id || x.source_id === pending.source_id)) return false;
  s.chapter.pending_mission_rewards.push(pending);
  return true;
}
function recordBuildingMissionCompletion(s, buildingId, seq, target) {
  const building = resolveBuilding(buildingId);
  if (!building) return false;
  s.chapter = isPlainObject(s.chapter) ? s.chapter : {};
  s.chapter.building_mission_counts = isPlainObject(s.chapter.building_mission_counts)
    ? s.chapter.building_mission_counts : {};
  s.chapter.building_mission_last = isPlainObject(s.chapter.building_mission_last)
    ? s.chapter.building_mission_last : {};
  s.chapter.building_mission_records = isPlainObject(s.chapter.building_mission_records)
    ? s.chapter.building_mission_records : {};
  s.chapter.building_mission_rotation_index =
    safeInteger(s.chapter.building_mission_rotation_index, 0, 0, null) % BUILDINGS.length;
  const safeSeq = safeInteger(seq, 0, 0, null);
  const safeTarget = Number.isInteger(target) ? target : null;
  s.chapter.building_mission_counts[building.id] =
    safeInteger(s.chapter.building_mission_counts[building.id], 0, 0, null) + 1;
  s.chapter.building_mission_last[building.id] = safeSeq;
  const old = isPlainObject(s.chapter.building_mission_records[building.id])
    ? s.chapter.building_mission_records[building.id] : {};
  s.chapter.building_mission_records[building.id] = {
    count: safeInteger(old.count, 0, 0, null) + 1,
    completed: safeInteger(old.completed, 0, 0, null) + 1,
    last_seq: safeSeq,
    last_target: safeTarget,
  };
  const idx = BUILDINGS.findIndex((b) => b.id === building.id);
  if (idx >= 0) s.chapter.building_mission_rotation_index = (idx + 1) % BUILDINGS.length;
  return true;
}
function linkedMissionContinuable(s, stored, ctx) {
  if (!isPlainObject(stored)) return { ok: false, reason: "linked_not_object" };
  const building = resolveBuilding(stored.building);
  if (!building || !BUILDING_MISSION_META[building.id])
    return { ok: false, reason: "linked_building" };
  if (building.implemented !== true || !FUNCTIONAL_BUILDING_IDS.has(building.id))
    return { ok: false, reason: "linked_unimplemented", building };
  const playerLevel = missionContext(s, ctx).level;
  if (playerLevel < buildingUnlockLevel(building))
    return { ok: false, reason: "linked_unlock_not_reached", building };
  if (!Number.isInteger(stored.seq) || stored.seq < 1)
    return { ok: false, reason: "linked_seq", building };
  if (!Number.isInteger(stored.level) || stored.level < 1 ||
      stored.level > buildingMaxLevel(building))
    return { ok: false, reason: "linked_level", building };
  if (!LINKED_COUNTERS.has(stored.counter))
    return { ok: false, reason: "linked_counter", building };
  if (!Number.isInteger(stored.baseline) || stored.baseline < 0)
    return { ok: false, reason: "linked_baseline", building };
  const currentBuildingLevel = normalizeBuildingLevel((s.buildings || {})[building.id]);
  if (currentBuildingLevel < stored.level)
    return { ok: false, reason: "linked_building_level_regressed", building };
  // لا نشترط buildingLevel < max: مهمة فُتحت قبل الحد الأقصى تستمر
  // وتُكمل وتُصرف مرة واحدة حتى لو وصل المبنى للحد بعد فتحها.
  return {
    ok: true,
    building,
    mission: {
      seq: stored.seq,
      building: building.id,
      level: stored.level,
      counter: stored.counter,
      baseline: stored.baseline,
    },
  };
}
function sanitizeStoredBuildingMissions(s, ctx) {
  const c = missionContext(s, ctx);
  s.chapter = isPlainObject(s.chapter) ? s.chapter : {};
  sanitizePendingMissionRewards(s);
  // ترحيل حفظ قديم idempotent بإصدار صريح: مرة واحدة فقط، بلا تصفير
  // claimed أو مستويات أو XP أو عملات، والمكافأة المستحقة مرة واحدة.
  const migrationVersion = safeInteger(s.chapter.building_missions_migration_version, 0, 0, null);
  if (migrationVersion < 1) s.chapter.building_missions_migration_version = 1;

  s.chapter.building_mission_counts = isPlainObject(s.chapter.building_mission_counts)
    ? s.chapter.building_mission_counts : {};
  s.chapter.building_mission_last = isPlainObject(s.chapter.building_mission_last)
    ? s.chapter.building_mission_last : {};
  s.chapter.building_mission_records = isPlainObject(s.chapter.building_mission_records)
    ? s.chapter.building_mission_records : {};
  for (const b of BUILDINGS) {
    const count = safeInteger(s.chapter.building_mission_counts[b.id], 0, 0, null);
    const last = safeInteger(s.chapter.building_mission_last[b.id], 0, 0, null);
    s.chapter.building_mission_counts[b.id] = count;
    s.chapter.building_mission_last[b.id] = last;
    const rec = isPlainObject(s.chapter.building_mission_records[b.id])
      ? s.chapter.building_mission_records[b.id] : {};
    s.chapter.building_mission_records[b.id] = {
      count: Math.max(count, safeInteger(rec.count, 0, 0, null)),
      last_seq: Math.max(last, safeInteger(rec.last_seq, 0, 0, null)),
      last_target: Number.isInteger(rec.last_target) ? rec.last_target : null,
      completed: safeInteger(rec.completed, 0, 0, null),
    };
  }
  s.chapter.building_mission_rotation_index =
    safeInteger(s.chapter.building_mission_rotation_index, 0, 0, null) % BUILDINGS.length;
  s.chapter.generated_seq = safeInteger(s.chapter.generated_seq, 0, 0, null);

  const generated = s.chapter.generated_mission;
  if (generated !== null && generated !== undefined) {
    const b = isPlainObject(generated) ? resolveBuilding(generated.building) : null;
    const seqOk = isPlainObject(generated) && Number.isInteger(generated.seq) && generated.seq >= 1;
    const targetOk = isPlainObject(generated) && Number.isInteger(generated.target) &&
      generated.target >= 2 && b && generated.target <= buildingMaxLevel(b);
    const buildingLevel = b ? normalizeBuildingLevel((s.buildings || {})[b.id]) : 1;
    const sourceOk = !!(b && seqOk && targetOk && BUILDING_MISSION_META[b.id]);
    const completed = sourceOk && generated.target <= buildingLevel;
    const eligibleNow = sourceOk && b.implemented === true &&
      FUNCTIONAL_BUILDING_IDS.has(b.id) && c.level >= buildingUnlockLevel(b);
    const continuable = eligibleNow &&
      (completed || (generated.target === buildingLevel + 1 &&
        buildingMissionReady(b, c.level, buildingLevel)));
    if (completed && !eligibleNow) {
      // إنجاز قديم لمبنى لم يعد مؤهلًا: مكافأة معلقة محفوظة، لا حذف.
      queuePendingMissionReward(s, {
        id: "pending-gen-" + generated.seq + "-" + b.id + "-" + generated.target,
        source_id: "gen-" + generated.seq + "-" + b.id + "-" + generated.target,
        kind: "generated", seq: generated.seq, building: b.id, target: generated.target,
      });
      s.chapter.generated_mission = null;
    } else if (continuable) {
      s.chapter.generated_mission = {
        seq: generated.seq, building: b.id, target: generated.target,
      };
    } else {
      quarantineChapterItem(s, "generated_mission", generated, "generated_not_continuable");
      s.chapter.generated_mission = null;
    }
  }

  const linked = s.chapter.linked_mission;
  if (linked !== null && linked !== undefined) {
    const checked = linkedMissionContinuable(s, linked, ctx);
    if (checked.ok) {
      s.chapter.linked_mission = checked.mission;
    } else {
      const b = checked.building || (isPlainObject(linked) ? resolveBuilding(linked.building) : null);
      const sourceProvable = !!(b && BUILDING_MISSION_META[b.id] &&
        Number.isInteger(linked.seq) && linked.seq >= 1 &&
        Number.isInteger(linked.level) && linked.level >= 1 &&
        linked.level <= buildingMaxLevel(b) &&
        LINKED_COUNTERS.has(linked.counter) &&
        Number.isInteger(linked.baseline) && linked.baseline >= 0 &&
        linkedMissionProgress(s, linked) >= 1);
      if (sourceProvable) {
        queuePendingMissionReward(s, {
          id: "pending-linked-" + linked.seq + "-" + b.id,
          source_id: "linked-" + linked.seq + "-" + b.id,
          kind: "linked", seq: linked.seq, building: b.id, target: linked.level,
        });
      } else {
        quarantineChapterItem(s, "linked_mission", linked, checked.reason);
      }
      s.chapter.linked_mission = null;
    }
  }
}
function pendingMissionRewardView(s) {
  sanitizePendingMissionRewards(s);
  const pending = s.chapter.pending_mission_rewards[0];
  if (!pending) return null;
  return {
    id: pending.id, source_id: pending.source_id, generated: true, pending_reward: true,
    seq: pending.seq, chapter: 3, stage: pending.seq, difficulty: "سهلة", type: "reward",
    target: 1, building: pending.building, char: "فيفيان كروس",
    title: pending.title, desc: "المكافأة مستحقة ومحفوظة، واستلامها لا يحتاج الذهاب لمبنى مقفول.",
    reward: pending.reward, progress: 1, done: true, claimed: false, locked: false,
    chapter_title: "مهام مستمرة: تطوير المدينة", chapter_goal: "المكافآت المستحقة محفوظة ولا تضيع عند إعادة حساب المهام",
  };
}
function generatedMissionView(s, ctx, stored) {
  sanitizeStoredBuildingMissions(s, ctx);
  const activeStored = isPlainObject(s.chapter.generated_mission)
    ? s.chapter.generated_mission : null;
  const seq = activeStored ? activeStored.seq
    : safeInteger((s.chapter || {}).generated_seq, 0, 0, null) + 1;
  let choice = null;
  if (activeStored) {
    choice = buildingMissionCandidates(s, ctx)
      .find((x) => x.building.id === activeStored.building) || null;
    if (choice) choice = { ...choice, target: activeStored.target };
  }
  if (!choice) choice = chooseBuildingMission(s, ctx);
  if (!choice) return null;
  const b = choice.building, meta = choice.meta, target = choice.target;
  const reward = generatedMissionReward(b, target);
  const impactText = "هيبة " + meta.impact.prestige + " • قوة " + meta.impact.power +
    " • ولاء " + meta.impact.loyalty + " • حرارة الشرطة " + meta.impact.heat + " • دخل " + meta.impact.income;
  const buildingLevel = normalizeBuildingLevel((s.buildings || {})[b.id]);
  return {
    id:"gen-" + seq + "-" + b.id + "-" + target, generated:true, seq,
    chapter:3, stage:seq, difficulty: target>=8?"صعبة":target>=5?"متوسطة":"سهلة",
    type:"building", target, building:b.id, char:meta.char,
    title:"طوّر " + b.name + " لمستوى " + target,
    desc:"أضعف مبنى مؤهل أولًا والتعادل بتناوب محفوظ: " + impactText + ". بعد التطوير تتفتح مهمة مرتبطة: " + meta.linked + ".",
    linked_mission:meta.linked, ranking:choice.ranking, reward,
    progress:Math.min(target, buildingLevel),
    done:buildingLevel >= target, claimed:false, locked:false,
    chapter_title:"مهام مستمرة: تطوير المدينة", chapter_goal:"أضعف مبنى مؤهل أولًا، والتعادل بمؤشر تناوب محفوظ، ولا مبنى مؤهل يُنسى",
  };
}
function linkedMissionView(s, stored, ctx) {
  const checked = linkedMissionContinuable(s, stored, ctx);
  if (!checked.ok) return null;
  const b = checked.building;
  const mission = checked.mission;
  const meta = BUILDING_MISSION_META[b.id];
  const progress = linkedMissionProgress(s, mission);
  return {
    id:"linked-" + mission.seq + "-" + b.id, generated:true, linked:true, seq:mission.seq,
    chapter:3, stage:mission.seq, difficulty:"متوسطة", type:"linked", target:1,
    building:b.id, char:meta.char, title:"مهمة مرتبطة: " + meta.linked,
    desc:"اتفتحت بعد تطوير " + b.name + " لمستوى " + mission.level + ". نفّذها من مكانها وبعدين استلم المكافأة.",
    reward:linkedMissionReward(b, mission.level),
    progress, done:progress>=1, claimed:false, locked:false,
    chapter_title:"مهام مستمرة: تطوير المدينة", chapter_goal:"كل تطوير يفتح مهمة مرتبطة بمبناه",
  };
}
function upcomingBuildingMissions(s, ctx, count) {
  const sim = { levels:{...(s.buildings || {})}, counts:{...((s.chapter || {}).building_mission_counts || {})},
    last:{...((s.chapter || {}).building_mission_last || {})},
    rotation_index:safeInteger((s.chapter || {}).building_mission_rotation_index, 0, 0, null),
    seq:safeInteger((s.chapter || {}).generated_seq, 0, 0, null) + 1 };
  const out = [];
  for (let i=0;i<(count||12);i++) {
    const choice = chooseBuildingMission(s, ctx, sim);
    if (!choice) break;
    out.push({ building:choice.building.id, name:choice.building.name, target:choice.target,
      importance:choice.meta.importance, ranking:choice.ranking });
    sim.levels[choice.building.id] = choice.target;
    sim.counts[choice.building.id] = (sim.counts[choice.building.id] || 0) + 1;
    sim.last[choice.building.id] = sim.seq;
    sim.rotation_index = (choice.catalog_index + 1) % BUILDINGS.length;
    sim.seq++;
  }
  return out;
}
function missionReward(m) {
  if (m.reward) return m.reward;
  const chapter = Math.max(1, m.chapter || 1), stage = Math.max(1, m.stage || 1);
  const scale = Math.pow(1.5, chapter - 1) * (1 + 0.4 * (stage - 1));
  return { money: Math.round((800 * scale) / 100) * 100,
           gems: Math.round(2 * scale), prestige: Math.min(3, 1 + Math.floor(stage / 4)) };
}
function campCapacity(s) {
  return 300 + (normalizeBuildingLevel((s.buildings || {}).bikers) +
    normalizeBuildingLevel((s.buildings || {}).mercenaries)) * 100;
}
function campUsed(s) {
  // القوات المرسلة في مهمة والمصابون في المستشفى لسه محسوبين على سعة
  // المعسكر، عشان عودتهم ما تعديش السعة ولا يتدرب بديلهم مكانهم.
  const available = Object.values(s.troops || {})
    .reduce((n, v) => n + safeInteger(v, 0, 0, null), 0);
  const dispatched = s.dispatch ? safeInteger(s.dispatch.troops, 0, 0, null) : 0;
  return available + dispatched + safeInteger(s.hospital_injured, 0, 0, null);
}
function splitInjured(units, injured) {
  // توزيع المصابين على أنواع القوات تناسبيًا بأكبر باقي، حتمي وقابل للاختبار.
  const total = Object.values(units).reduce((n, v) => n + v, 0);
  const out = {};
  if (!total || !injured) { for (const k of Object.keys(units)) out[k] = 0; return out; }
  let assigned = 0;
  const parts = Object.entries(units).map(([name, count]) => {
    const exact = (injured * count) / total;
    const base = Math.min(count, Math.floor(exact));
    out[name] = base; assigned += base;
    return { name, count, frac: exact - Math.floor(exact) };
  }).sort((a, b) => b.frac - a.frac);
  for (const p of parts) {
    if (assigned >= injured) break;
    if (out[p.name] < p.count) { out[p.name]++; assigned++; }
  }
  return out;
}
function missionProgress(s, m) {
  const ch = s.chapter || {};
  let v = 0;
  if (m.type === "building") v = normalizeBuildingLevel((s.buildings || {})[m.building]);
  else if (m.type === "troops") v = campUsed(s);
  else if (m.type === "takeover") v = ch.takeover ? 1 : 0;
  else if (m.type === "decision") v = (ch.decisions && ch.decisions[m.id]) ? 1 : 0;
  else if (m.type === "dialogues") v = Object.keys(s.dialogue_done || {}).length;
  else if (m.type === "items") v = (s.items || []).length;
  else if (m.type === "hired") v = (s.gang_members || []).length;
  else if (m.type === "scenarios") v = safeInteger(s.scenario, 0, 0, null);
  return Math.min(m.target, Math.max(0, safeInteger(v, 0, 0, null)));
}
function chapterView(s, ctx) {
  sanitizeStoredBuildingMissions(s, ctx);
  const c = missionContext(s, ctx);
  const claimed = (s.chapter && s.chapter.claimed) || [];
  let seenCurrent = false;
  const missions = CHAPTER_MISSIONS.flatMap((m) => {
    const isClaimed = claimed.includes(m.id);
    const building = BUILDINGS.find((b) => b.id === m.building);
    // مهمة فصل لمبنى مقفول أو غير منفذ وظيفيًا لا تُعرض ولا تعلق
    // التقدم؛ تدخل عند جاهزية مبناها، والمستلمة تبقى في السجل.
    if (!isClaimed && building && !buildingState(building, c.level, (s.buildings || {})[building.id]).open) return [];
    const progress = missionProgress(s, m);
    const locked = seenCurrent && !isClaimed;
    if (!isClaimed && !seenCurrent) seenCurrent = true;
    return [{ ...m, reward: missionReward(m), progress, done: progress >= m.target,
             claimed: isClaimed, locked,
             chapter_title: CHAPTER_INFO[m.chapter].title, chapter_goal: CHAPTER_INFO[m.chapter].goal }];
  });
  let current = pendingMissionRewardView(s) || missions.find((m) => !m.claimed) || null;
  let upcoming = [];
  if (current && current.pending_reward) missions.push(current);
  if (!current) {
    const linked = linkedMissionView(s, (s.chapter || {}).linked_mission, ctx);
    const generated = linked ? null : generatedMissionView(s, ctx, (s.chapter || {}).generated_mission);
    current = linked || generated;
    if (generated) {
      s.chapter = s.chapter || {};
      s.chapter.generated_mission = { seq:generated.seq, building:generated.building, target:generated.target };
    }
    if (current) missions.push(current);
    upcoming = upcomingBuildingMissions(s, ctx, 24);
  }
  const info = current && current.chapter === 3
    ? { title: current.chapter_title, goal: current.chapter_goal }
    : CHAPTER_INFO[current ? current.chapter : 2];
  return { title: info.title, goal: info.goal, missions,
           current: current ? current.id : null, upcoming_buildings: upcoming,
           continuous: !missions.some((m)=>!m.generated && !m.claimed),
           waiting_for_eligible_building: !current && !missions.some((m)=>!m.generated && !m.claimed),
           takeover_done: !!(s.chapter && s.chapter.takeover) };
}

function quarantineBalance(s, key, value) {
  if (!isPlainObject(s.balance_quarantine)) s.balance_quarantine = {};
  if (!Object.hasOwn(s.balance_quarantine, key)) s.balance_quarantine[key] = value;
}
function normalizeState(input) {
  const s = isPlainObject(input) ? input : {};
  // تنظيف قوات النظام القديم: جنود العائلة والسائقون وباقي وحدات
  // التدريب الملغية تتمسح، والحراس الشخصيون وفنيو الاتصالات يتحولون
  // لأدوار التقديم الحالية حفاظًا على تقدم اللاعب.
  s.buildings = isPlainObject(s.buildings) ? s.buildings : {};
  for (const b of BUILDINGS) s.buildings[b.id] = normalizeBuildingLevel(s.buildings[b.id]);
  s.troops = isPlainObject(s.troops) ? s.troops : {};
  const t = s.troops;
  for (const [legacy, current] of [["الحراس الشخصيون", "الحراس"], ["فنيو اتصالات", "مشغلو الاتصالات"]]) {
    if (Object.hasOwn(t, legacy)) {
      t[current] = safeInteger(t[current], 0, 0, null) + safeInteger(t[legacy], 0, 0, null);
      delete t[legacy];
    }
  }
  const allowed = new Set();
  for (const b of BUILDINGS) for (const u of b.units) allowed.add(u.name);
  for (const r of APPLICANT_ROLES) allowed.add(r.label);
  for (const k of Object.keys(t)) {
    const count = safeInteger(t[k], 0, 0, null);
    if (!allowed.has(k) || count <= 0) delete t[k];
    else t[k] = count;
  }
  s.loyalty = safeInteger(s.loyalty, 50, 0, 100);
  s.applicants = isPlainObject(s.applicants) ? s.applicants : {};
  for (const role of APPLICANT_ROLES) {
    const rec = isPlainObject(s.applicants[role.id]) ? s.applicants[role.id] : {};
    s.applicants[role.id] = {
      seq: safeInteger(rec.seq, 0, 0, null),
      next_at: safeInteger(rec.next_at, 0, 0, null),
    };
  }
  s.chapter = isPlainObject(s.chapter) ? s.chapter : {};
  s.chapter.claimed = Array.isArray(s.chapter.claimed)
    ? [...new Set(s.chapter.claimed.filter((x) => typeof x === "string"))] : [];
  s.chapter.building_mission_counts = isPlainObject(s.chapter.building_mission_counts)
    ? s.chapter.building_mission_counts : {};
  s.chapter.building_mission_last = isPlainObject(s.chapter.building_mission_last)
    ? s.chapter.building_mission_last : {};
  s.chapter.building_mission_records = isPlainObject(s.chapter.building_mission_records)
    ? s.chapter.building_mission_records : {};
  s.chapter.building_mission_rotation_index =
    safeInteger(s.chapter.building_mission_rotation_index, 0, 0, null) % BUILDINGS.length;
  s.chapter.generated_seq = safeInteger(s.chapter.generated_seq, 0, 0, null);
  sanitizePendingMissionRewards(s);
  s.counters = isPlainObject(s.counters) ? s.counters : {};
  s.counters.dispatch_claims = safeInteger(s.counters.dispatch_claims, 0, 0, null);
  s.counters.char_missions_total = safeInteger(s.counters.char_missions_total, 0, 0, null);
  s.scenario = safeInteger(s.scenario, 0, 0, null);
  if (finiteNumber(s.xp) !== null) s.xp = safeInteger(s.xp, 0, 0, null);
  // xp غائبة/تالفة تترك لـensureXp حتى يقدّرها من التقدم ولا ينزل مستوى قديم.
  s.char_skills = isPlainObject(s.char_skills) ? s.char_skills : {};
  s.char_levels = isPlainObject(s.char_levels) ? s.char_levels : {};
  for (const ch of CHARACTERS) {
    if (Object.hasOwn(s.char_levels, ch.id))
      s.char_levels[ch.id] = safeInteger(s.char_levels[ch.id], 1, 1, 10);
    const rec = skillRecord(s, ch.id);
    if (Object.hasOwn(s.char_skills, ch.id)) s.char_skills[ch.id] = rec;
  }
  s.rewards = isPlainObject(s.rewards) ? s.rewards : {};
  for (const k of Object.keys(s.rewards)) s.rewards[k] = safeInteger(s.rewards[k], 0, 0, null);
  normalizeItemsState(s);
  s.hospital_injured = safeInteger(s.hospital_injured, 0, 0, null);
  s.hospital_units = isPlainObject(s.hospital_units) ? s.hospital_units : {};
  for (const k of Object.keys(s.hospital_units)) {
    const count = safeInteger(s.hospital_units[k], 0, 0, null);
    if (count > 0) s.hospital_units[k] = count;
    else delete s.hospital_units[k];
  }
  s.gang_members = Array.isArray(s.gang_members)
    ? s.gang_members.filter((x) => isPlainObject(x)) : [];
  s.power = powerForState(s);
  if (s.gems === undefined) {
    s.gems = 10; // رصيد بداية اللاعب الجديد فقط عند غياب الحقل أصلًا.
  } else if (finiteNumber(s.gems) === null || s.gems < 0) {
    // قيمة موجودة لكن غير قابلة للإثبات: نحفظ الأصل للمراجعة ولا نخترع
    // رصيدًا قابلًا للصرف ولا نمسح الدليل صامتًا.
    quarantineBalance(s, "gems", s.gems);
    s.gems = 0;
  } else {
    s.gems = safeInteger(s.gems, 0, 0, null);
  }
  return s;
}
function normalizePlayerColumns(player) {
  const state = normalizeState(player.state);
  player.state = state;
  if (finiteNumber(player.money) === null || player.money < 0) {
    quarantineBalance(state, "money", player.money === undefined ? null : player.money);
    player.money = 0;
  } else player.money = safeInteger(player.money, 0, 0, null);
  if (finiteNumber(player.prestige) === null) {
    quarantineBalance(state, "prestige", player.prestige === undefined ? null : player.prestige);
  }
  player.prestige = clampPrestige(player.prestige);
  if (finiteNumber(player.heat) === null) {
    quarantineBalance(state, "heat", player.heat === undefined ? null : player.heat);
  }
  player.heat = safeInteger(player.heat, 0, 0, 100);
  if (finiteNumber(player.level) === null) {
    quarantineBalance(state, "level", player.level === undefined ? null : player.level);
  }
  player.level = normalizePlayerLevel(player.level);
  return player;
}

function applicantView(s, role, now) {
  const rec = (s.applicants || {})[role.id] || {};
  const seq = safeInteger(rec.seq, 0, 0, null);
  const nextAt = safeInteger(rec.next_at, 0, 0, null);
  const hired = safeInteger((s.troops || {})[role.label], 0, 0, null);
  if (now < nextAt) {
    return { role: role.id, label: role.label, title: role.title, building: role.building,
             hired, pending: null, next_in_seconds: nextAt - now };
  }
  const p = role.pool[seq % role.pool.length];
  return { role: role.id, label: role.label, title: role.title, building: role.building,
           hired, next_in_seconds: 0,
           pending: { id: role.id + "-" + seq, name: p.name, nationality: p.nationality,
                      traits: p.traits, skill: p.skill, loyalty: p.loyalty, face: p.face,
                      cost: role.cost, prestige: role.prestige } };
}

const MAX_LEVEL = 60;
const ALLIANCES_LEVEL = 35;
const INCOME_CAP_MINUTES = 120;

// الدخل التلقائي: مصدر واحد للمعدل والتراكم والتسوية. التسوية بالثانية
// مع الاحتفاظ بكسر العملة داخل last_income، فلا يضيع جزء الدقيقة ولا
// يقل المعدل الفعلي عن دخل المباني المعلن (3105/ساعة عند مستوى 1).
function incomeRatePerHour(s) {
  return BUILDINGS.reduce((sum, b) =>
    sum + b.income * normalizeBuildingLevel((s.buildings || {})[b.id]), 0);
}
function incomeCapAmount(s) {
  return incomeRatePerHour(s) * (INCOME_CAP_MINUTES / 60);
}
function incomePendingAmount(s, nowSec) {
  const rate = incomeRatePerHour(s);
  const last = Number(s.last_income);
  if (!rate || !Number.isFinite(last) || last <= 0) return 0;
  const elapsed = Math.max(0, nowSec - last);
  return Math.floor((Math.min(INCOME_CAP_MINUTES * 60, elapsed) * rate) / 3600);
}
function settleIncome(s, nowSec) {
  const rate = incomeRatePerHour(s);
  const cap = incomeCapAmount(s);
  const last = Number(s.last_income);
  if (!Number.isFinite(last) || last <= 0) {
    s.last_income = nowSec;
    return { gain: 0, rate, cap, elapsed: 0, creditedSeconds: 0, changed: true };
  }
  const elapsed = Math.max(0, nowSec - last);
  const creditedSeconds = Math.min(INCOME_CAP_MINUTES * 60, elapsed);
  const gain = rate ? Math.floor((creditedSeconds * rate) / 3600) : 0;
  if (elapsed >= INCOME_CAP_MINUTES * 60) {
    // عند بلوغ حد التراكم يُهدر ما فوقه ويبدأ العداد من الآن.
    s.last_income = nowSec;
  } else if (rate && gain > 0) {
    // نقدّم المؤقت بقدر العملة المضافة فقط؛ الباقي الكسري يظل مستحقًا.
    s.last_income = last + (gain * 3600) / rate;
  }
  return { gain, rate, cap, elapsed, creditedSeconds, changed: gain > 0 || elapsed >= INCOME_CAP_MINUTES * 60 };
}
const LEADERBOARD_RETURN = 20;
const LEADERBOARD_STORE = 100;

function json(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders },
  });
}

function errorJson(message, status, extra = {}) {
  return json({ error: message, ...extra }, status);
}

function kvOf(env) {
  const kv = env && env.DONDARO_KV;
  return kv && typeof kv.get === "function" && typeof kv.put === "function" ? kv : null;
}

function dbOf(env) {
  const db = env && env.DB;
  return db && typeof db.prepare === "function" ? db : null;
}

function storageMissing() {
  return errorJson("التخزين غير مربوط: اربط D1 باسم DB قبل استخدام اللعبة", 500);
}

function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newState() {
  return {
    buildings: Object.fromEntries(BUILDINGS.map((b) => [b.id, 1])),
    troops: {},
    loyalty: 50,
    applicants: {},
    items: [],
    item_levels: {},
    item_balance_version: ITEM_BALANCE_VERSION,
    item_prestige_total: 0,
    item_prestige_cap: ITEM_PRESTIGE_CAP,
    item_prestige_awards: {},
    item_badges: [],
    item_legacy_levels: {},
    rewards: {},
    char_levels: {},
    char_skills: {},
    gang_members: [],
    power: 10,
    scenario: 0,
    xp: 0,
    flags: {},
    relations: {},
    last_income: Math.floor(Date.now() / 1000),
    lang: "ar",
  };
}

// v3.25: المستوى من خبرة XP بتتكسب من اللعب نفسه (حوارات ومهام وتطوير
// وتدريب)، مش من الهيبة بس — قبل كده المستوى كان أقصاه 6 والتحالفات
// عند 35 مستحيلة. منحنى هادي: مستوى 35 عند 12920 XP و60 عند 37170.
function xpForLevel(level) {
  const n = Math.max(0, normalizePlayerLevel(level) - 1);
  return 40 * n + 10 * n * n;
}
function levelFromXp(xpInput) {
  const xp = safeInteger(xpInput, 0, 0, null);
  let lvl = 1;
  while (lvl < MAX_LEVEL && xp >= xpForLevel(lvl + 1)) lvl++;
  return lvl;
}
function seedXp(s, prestige) {
  // تقدير خبرة اللاعبين القدام من تقدمهم المحفوظ، عشان محدش ينزل مستوى.
  const buildings = BUILDINGS.reduce((n, b) =>
    n + Math.max(0, normalizeBuildingLevel((s.buildings || {})[b.id]) - 1), 0) * 40;
  const troops = Object.values(s.troops || {})
    .reduce((n, v) => n + safeInteger(v, 0, 0, null), 0) * 2;
  const dialogues = Object.keys(s.dialogue_done || {}).length * 25;
  const levelDialogues = Object.keys(s.level_dialogue_done || {}).length * 40;
  const items = (s.items || []).length * 40;
  const claimed = ((s.chapter || {}).claimed || []).length * 60;
  return buildings + troops + dialogues + levelDialogues + items + claimed +
    safeInteger(s.scenario, 0, 0, null) * 25 +
    Math.max(0, clampPrestige(prestige) - 10) * 10;
}
function ensureXp(s, prestige, storedLevel) {
  if (finiteNumber(s.xp) === null || s.xp < 0) {
    s.xp = Math.max(seedXp(s, prestige), xpForLevel(normalizePlayerLevel(storedLevel)));
  } else {
    s.xp = safeInteger(s.xp, 0, 0, null);
  }
  return s.xp;
}

function pub(p) {
  normalizePlayerColumns(p);
  const s = p.state;
  ensureXp(s, p.prestige, p.level);
  const effLevel = Math.max(p.level, levelFromXp(s.xp));
  const nowSec = Math.floor(Date.now() / 1000);
  const applicantViews = APPLICANT_ROLES.map((r) => applicantView(s, r, nowSec));
  return {
    id: p.id,
    name: p.name,
    city: CITY,
    level: effLevel,
    xp: s.xp,
    xp_next: effLevel >= MAX_LEVEL ? null : xpForLevel(effLevel + 1),
    money: p.money,
    gems: s.gems,
    prestige: clampPrestige(p.prestige),
    prestige_min: PRESTIGE_MIN,
    prestige_max: PRESTIGE_MAX,
    power: powerForState(s),
    power_max: 100,
    challenge: challengeFor(s, clampPrestige(p.prestige), nowSec),
    heat: p.heat,
    buildings: BUILDINGS.map((b) => {
      const state = buildingState(b, effLevel, s.buildings[b.id]);
      return {
        id: b.id, name: b.name, income: state.open ? b.income : 0,
        troop: state.open && b.units.length ? b.units[0].name : null,
        trainable: state.open && b.units.length > 0,
        units: state.open ? b.units.map((u) => ({
          name: u.name, image: u.image || null, cost: u.cost, tier: u.tier || 1,
          power: u.power || 1, req: u.req || 1, icon: u.icon || "🪖",
          unlocked: (normalizeBuildingLevel(s.buildings[b.id]) >= (u.req || 1)),
          owned: safeInteger(s.troops[u.name], 0, 0, null),
        })) : [],
        applicants: state.open ? applicantViews.filter((a) => a.building === b.id) : [],
        staff: state.open ? b.staff : [],
        locked_until: b.locked_until || null,
        locked: state.locked,
        future: state.future,
        functional: state.implemented,
        unlock_level: state.unlock_level,
        level_reached: state.level_reached,
        implemented: state.implemented,
        development_enabled: state.development_enabled,
        open: state.open,
        state_status: state.status,
        state_reason: state.reason,
        development_eligible: state.development_eligible,
        mission_ready: state.mission_ready,
        mission_eligibility: state.mission_eligibility,
        level: normalizeBuildingLevel(s.buildings[b.id]),
        display_level: state.display_level,
        max_level: b.max_level || 10,
        upgrade_cost: state.development_eligible ? 500 * normalizeBuildingLevel(s.buildings[b.id]) : null,
        characters: state.open
          ? CHARACTERS.filter((ch) => CHARACTER_BUILDINGS[ch.id] === b.id).map((ch) => ch.id)
          : [],
        skill_max_rank: state.open ? skillMaxRankForBuilding(s.buildings[b.id]) : 0,
      };
    }),
    troops: s.troops,
    dispatch: s.dispatch || null,
    hospital_injured: safeInteger(s.hospital_injured, 0, 0, null),
    hospital_units: s.hospital_units || {},
    camp_capacity: campCapacity(s),
    camp_used: campUsed(s),
    chapter: chapterView(s, { level:effLevel, prestige:p.prestige, power:powerForState(s), loyalty:s.loyalty, heat:p.heat, money:p.money }),
    loyalty: s.loyalty,
    applicants: applicantViews,
    scenario: (() => { const sc = SCENARIOS[safeInteger(s.scenario, 0, 0, null) % SCENARIOS.length]; const flags = s.flags || {}; const text = sc.id === 6 && flags.wise_killed ? 'يا زعيم، اللي جايين على القصر دول أهل الحكيم طالبين الثأر. نهاجمهم بره ولا نعملهم كمين جوه؟' : sc.id === 5 && flags.betrayal_forgiven ? 'العيلة المنافسة سمعت إنك سامحت رجالتك، وجاية تتفاوض باحترام. نتفاوض من قوة ولا نفرض شروطنا؟' : sc.text; return { id: sc.id, title: sc.title, from: sc.from, text, choices: sc.choices, step: (safeInteger(s.scenario, 0, 0, null) % SCENARIOS.length) + 1, total: SCENARIOS.length }; })(),
    item_prestige_total: s.item_prestige_total,
    item_prestige_cap: ITEM_PRESTIGE_CAP,
    item_prestige_remaining: Math.max(0, ITEM_PRESTIGE_CAP - s.item_prestige_total),
    item_badges: s.item_badges || [],
    items: ITEMS.map((it) => { const owned = (s.items || []).includes(it.id);
      const lvl = owned ? safeInteger((s.item_levels || {})[it.id], 1, 1, 10) : 0;
      const legacy = owned && lvl > it.max_level;
      const nextLevel = owned && lvl < it.max_level ? lvl + 1 : null;
      const milestone = nextLevel ? (it.milestone_prestige[nextLevel] || 0) : 0;
      const prestigeRemaining = Math.max(0, ITEM_PRESTIGE_CAP - s.item_prestige_total);
      return { ...it, owned, level: lvl, legacy,
        display_level: owned ? lvl + "/" + it.max_level : "0/" + it.max_level,
        unlocked: owned || effLevel >= it.unlock_level,
        unlock_level: it.unlock_level,
        gem_price: it.gem_price || null,
        upgrade_cost: nextLevel ? it.upgrade_costs[lvl - 1] : null,
        upgrade_prestige: Math.min(milestone, prestigeRemaining),
        upgrade_milestone_prestige: milestone,
        upgrade_badge_gems: milestone > prestigeRemaining ? 5 : 0,
        next_level: nextLevel,
        level_desc_current: owned ? it.level_desc[itemImageLevel(it, lvl) - 1] : it.level_desc[0],
        next_level_desc: nextLevel ? it.level_desc[nextLevel - 1] : null,
        image: itemImagePath(it, owned ? lvl : 1),
        next_image: nextLevel ? itemImagePath(it, nextLevel) : null }; }),
    income_per_hour: incomeRatePerHour(s),
    income_pending: incomePendingAmount(s, nowSec),
    income_cap: incomeCapAmount(s),
    income_cap_minutes: INCOME_CAP_MINUTES,
    income_auto: true,
    alliances_unlocked: effLevel >= ALLIANCES_LEVEL,
    rewards: s.rewards || {},
    char_levels: s.char_levels || {},
    char_prestige: s.char_prestige || {},
    char_missions: s.char_missions || {},
    char_skills: Object.fromEntries(CHARACTERS.map((ch) => [ch.id, skillView(s, ch)])),
    gang_members: [
      ...CHARACTERS.map((ch) => {
        const sk = skillView(s, ch);
        return { id: ch.id, name: ch.name, type: "character", building: sk.building,
          building_name: sk.building_name, level: safeInteger((s.char_levels || {})[ch.id], 1, 1, 10),
          skill_rank: sk.rank, skill_name: sk.branch === null ? null : sk.options[sk.branch].name,
          prestige_contribution: safeInteger((s.char_prestige || {})[ch.id], 0, 0, null) };
      }),
      ...(s.gang_members || []),
      // قوات قديمة مجمعة قبل سجل الأفراد: تظهر كفرق، من غير تكرار
      // الأعضاء الجدد المسجلين فرديًا عند قبول طلب التوظيف.
      ...Object.entries(s.troops || {}).map(([label, count]) => {
        const individual = (s.gang_members || []).filter((m) => m.troop_label === label).length;
        const rest = Math.max(0, safeInteger(count, 0, 0, null) - individual);
        return rest ? { id: "troop-" + label, name: label, type: "troop", count: rest,
          level: 1, skill_rank: 0, skill_name: null, prestige_contribution: 0 } : null;
      }).filter(Boolean),
    ],
    dialogues: Object.fromEntries(Object.keys(DIALOGUE_LIBRARY).map((id) => [id, dialogueFor(s, id)])),
    dialogue_counts: Object.fromEntries(Object.entries(DIALOGUE_LIBRARY).map(([id, lib]) => [id, lib.items.length])),
    world: WORLD_INFO,
    level_dialogue: levelDialogueFor(s, clampPrestige(p.prestige), p.heat),
    flags: s.flags || {},
    relations: s.relations || {},
    max_level: MAX_LEVEL,
    lang: s.lang || "ar",
    google_linked: !!p.google_sub,
    google_email: p.google_sub ? (p.google_email || null) : null,
  };
}

function saveResultFromRun(res) {
  const changes = res && res.meta ? res.meta.changes : undefined;
  if (changes === 1) return { ok: true, code: "saved", changes };
  if (changes === 0) return { ok: false, code: "version_conflict", changes };
  return { ok: false, code: "save_unconfirmed", changes: changes === undefined ? null : changes };
}
async function createPlayer(db, token, player) {
  normalizePlayerColumns(player);
  player.state = { ...player.state, _v: 1 };
  player.version = 1;
  const res = await db.prepare(
    "INSERT INTO players (token,id,name,city,level,money,prestige,heat,state,created) VALUES (?,?,?,?,?,?,?,?,?,?)"
  ).bind(token, player.id, player.name, player.city, player.level, player.money,
    player.prestige, player.heat, JSON.stringify(player.state), player.created).run();
  const result = saveResultFromRun(res);
  // INSERT بلا ON CONFLICT: token موجود لا يُكتب فوقه أبدًا.
  if (!result.ok && result.code === "version_conflict")
    return { ok: false, code: "token_conflict", changes: 0 };
  return result;
}
async function savePlayer(db, token, player, expectedVersion) {
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0)
    return { ok: false, code: "save_unconfirmed", changes: null };
  normalizePlayerColumns(player);
  const nextVersion = expectedVersion + 1;
  player.state = { ...player.state, _v: nextVersion };
  const res = await db.prepare(
    "UPDATE players SET name=?,city=?,level=?,money=?,prestige=?,heat=?,state=? WHERE token=? AND COALESCE(json_extract(state,'$._v'),0)=?"
  ).bind(player.name, player.city, player.level, player.money, player.prestige,
    player.heat, JSON.stringify(player.state), token, expectedVersion).run();
  const result = saveResultFromRun(res);
  if (result.ok) player.version = nextVersion;
  return result;
}
function saveFailureResponse(result) {
  if (result && result.code === "version_conflict")
    return errorJson("حصل تعارض حفظ من طلب متزامن يا زعيم، حدّث وحاول تاني — ما ضاعش أي تحديث",
      409, { code: "version_conflict" });
  return errorJson("الحفظ مش مؤكد من قاعدة البيانات يا زعيم، حدّث وحاول تاني قبل أي إجراء جديد",
    503, { code: "save_unconfirmed" });
}

async function readBody(request) {
  const text = await request.text();
  if (!text) return {};
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return data;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ربط Google/Gmail: OAuth/OpenID Connect فقط، بلا كلمة سر Gmail عندنا.
// الأسرار في Cloudflare Secrets: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.
// تهيئة مخطط المصادقة: وعد واحد لكل كائن DB (WeakMap) فلا علامة عامة
// تتسرب بين قواعد منفصلة، وكل خطوة idempotent وآمنة عند التزامن حتى
// لو وصلت طلبات متوازية بكائنات DB مختلفة لنفس القاعدة.
const authSchemaPromises = new WeakMap();
async function tableColumns(db, table) {
  const cols = await db.prepare("PRAGMA table_info(" + table + ")").bind().all();
  return new Set(((cols && cols.results) || []).map((c) => c.name));
}
async function addColumnIfMissing(db, table, column, type) {
  if ((await tableColumns(db, table)).has(column)) return;
  try {
    await db.prepare("ALTER TABLE " + table + " ADD COLUMN " + column + " " + type).bind().run();
  } catch (e) {
    // سباق تهيئة متزامن: عمود أُضيف بين الفحص والإضافة ليس خطأ.
    if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
  }
}
async function initAuthSchema(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, player_token TEXT, created INTEGER, expires INTEGER)").bind().run();
  await db.prepare("CREATE TABLE IF NOT EXISTS oauth_states (state_hash TEXT PRIMARY KEY, mode TEXT, player_token TEXT, browser_hash TEXT, nonce_hash TEXT, created INTEGER, expires INTEGER)").bind().run();
  await addColumnIfMissing(db, "players", "google_sub", "TEXT");
  await addColumnIfMissing(db, "players", "google_email", "TEXT");
  await addColumnIfMissing(db, "oauth_states", "browser_hash", "TEXT");
  await addColumnIfMissing(db, "oauth_states", "nonce_hash", "TEXT");
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_players_google_sub ON players(google_sub) WHERE google_sub IS NOT NULL").bind().run();
  // تحقق فعلي من اكتمال المخطط قبل إعلان الجاهزية.
  const need = {
    players: ["google_sub", "google_email"],
    oauth_states: ["state_hash", "mode", "player_token", "browser_hash", "nonce_hash", "expires"],
    sessions: ["token_hash", "player_token", "expires"],
  };
  for (const [table, cols] of Object.entries(need)) {
    const have = await tableColumns(db, table);
    for (const c of cols) if (!have.has(c)) throw new Error("auth schema incomplete: " + table + "." + c);
  }
  const idx = await db.prepare("PRAGMA index_list(players)").bind().all();
  const found = ((idx && idx.results) || []).find((r) => r.name === "idx_players_google_sub");
  if (!found || !Number(found.unique)) throw new Error("auth schema incomplete: idx_players_google_sub");
  const now = Math.floor(Date.now() / 1000);
  await db.prepare("DELETE FROM oauth_states WHERE expires < ?").bind(now).run();
  await db.prepare("DELETE FROM sessions WHERE expires < ?").bind(now).run();
}
function ensureAuthSchema(db) {
  let p = authSchemaPromises.get(db);
  if (!p) {
    p = initAuthSchema(db).catch((e) => { authSchemaPromises.delete(db); throw e; });
    authSchemaPromises.set(db, p);
  }
  return p;
}
function googleConfig(env, request) {
  const clientId = env && env.GOOGLE_CLIENT_ID;
  const clientSecret = env && env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  const origin = new URL(request.url).origin;
  return { clientId, clientSecret, redirectUri: origin + "/auth/google/callback" };
}
const GOOGLE_SETUP_MSG = "ربط Google لسه محتاج إعداد OAuth Client من محمد (GOOGLE_CLIENT_ID/SECRET في Cloudflare Secrets)";
const OAUTH_COOKIE = "dondaro_oauth";
function getCookie(request, name) {
  const m = new RegExp("(?:^|;\\s*)" + name + "=([^;]+)").exec(request.headers.get("Cookie") || "");
  return m ? m[1] : null;
}
function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function googleStart(request, db, env, mode, playerToken) {
  const cfg = googleConfig(env, request);
  if (!cfg) return errorJson(GOOGLE_SETUP_MSG, 501, { code: "google_setup_needed" });
  await ensureAuthSchema(db);
  const state = randomHex(24);
  // ربط التدفق بالمتصفح الذي بدأه (ضد Login CSRF): قيمة عشوائية في
  // كوكي مؤقت HttpOnly، ولا نحفظ في القاعدة إلا بصمتها. SameSite=Lax
  // ضروري حتى يصل الكوكي مع عودة Google كتنقل علوي GET، وStrict يحجبه.
  const browserNonce = randomHex(24);
  const nonce = randomHex(24);
  const now = Math.floor(Date.now() / 1000);
  await db.prepare("INSERT INTO oauth_states (state_hash,mode,player_token,browser_hash,nonce_hash,created,expires) VALUES (?,?,?,?,?,?,?)")
    .bind(await sha256Hex(state), mode, playerToken || null,
      await sha256Hex(browserNonce), await sha256Hex(nonce), now, now + 600).run();
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", cfg.clientId);
  u.searchParams.set("redirect_uri", cfg.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", state);
  u.searchParams.set("nonce", nonce);
  u.searchParams.set("prompt", "select_account");
  return json({ url: u.toString() }, 200, {
    "Set-Cookie": OAUTH_COOKIE + "=" + browserNonce +
      "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600",
  });
}
async function googleCallback(request, db, env) {
  const url = new URL(request.url);
  const clearOauth = OAUTH_COOKIE + "=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";
  const back = (q, cookie) => {
    const headers = new Headers({ Location: "/?" + q });
    headers.append("Set-Cookie", clearOauth);
    if (cookie) headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 302, headers });
  };
  const cfg = googleConfig(env, request);
  if (!cfg) return back("google=setup-needed");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return back("google=error");
  await ensureAuthSchema(db);
  const stateHash = await sha256Hex(state);
  const st = await db.prepare("SELECT * FROM oauth_states WHERE state_hash = ?").bind(stateHash).first();
  // استعمال واحد: يُستهلك state حتى عند فشل التحقق، فلا إعادة تشغيل.
  await db.prepare("DELETE FROM oauth_states WHERE state_hash = ?").bind(stateHash).run();
  const now = Math.floor(Date.now() / 1000);
  if (!st || st.expires < now || (st.mode !== "link" && st.mode !== "login"))
    return back("google=error&reason=state");
  // العودة يجب أن تأتي من نفس المتصفح الذي بدأ التدفق.
  const browserNonce = getCookie(request, OAUTH_COOKIE);
  if (!browserNonce || !st.browser_hash ||
      !timingSafeEqual(await sha256Hex(browserNonce), st.browser_hash))
    return back("google=error&reason=browser");
  // تبادل الكود والتحقق من id_token عند Google مباشرة
  const tokRes = await fetch("https://oauth2.googleapis.com/token", { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: cfg.clientId, client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri, grant_type: "authorization_code" }) });
  if (!tokRes.ok) return back("google=error&reason=exchange");
  const tok = await tokRes.json().catch(() => null);
  if (!tok || typeof tok.id_token !== "string" || !tok.id_token ||
      (tok.token_type && String(tok.token_type).toLowerCase() !== "bearer"))
    return back("google=error&reason=exchange");
  const infoRes = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(tok.id_token));
  if (!infoRes.ok) return back("google=error&reason=verify");
  const info = await infoRes.json().catch(() => null);
  // شروط OpenID Connect: الجمهور والمُصدِر والهوية والانتهاء ووقت الإصدار
  // والبريد الموثق وnonce المربوط بهذا التدفق، وazp إن وُجد.
  const exp = Number(info && info.exp || 0);
  const iat = Number(info && info.iat || 0);
  if (!info || info.aud !== cfg.clientId || typeof info.sub !== "string" || !info.sub ||
      !(info.iss === "accounts.google.com" || info.iss === "https://accounts.google.com") ||
      !(exp > now) || !(iat > 0) || iat > now + 300 || iat < now - 7200 ||
      String(info.email_verified) !== "true" ||
      typeof info.email !== "string" || !info.email.includes("@") ||
      (info.azp && info.azp !== cfg.clientId) ||
      !st.nonce_hash || typeof info.nonce !== "string" ||
      !timingSafeEqual(await sha256Hex(info.nonce), st.nonce_hash))
    return back("google=error&reason=verify");
  const existing = await db.prepare("SELECT * FROM players WHERE google_sub = ?").bind(info.sub).first();
  let playerToken = null;
  if (st.mode === "link") {
    if (!st.player_token) return back("google=error&reason=state");
    if (existing && existing.token !== st.player_token) return back("google=error&reason=already-linked");
    const me = await db.prepare("SELECT * FROM players WHERE token = ?").bind(st.player_token).first();
    if (!me) return back("google=error&reason=state");
    if (me.google_sub && me.google_sub !== info.sub) return back("google=error&reason=confirm-relink");
    await db.prepare("UPDATE players SET google_sub=?,google_email=? WHERE token=?")
      .bind(info.sub, info.email || null, st.player_token).run();
    playerToken = st.player_token;
  } else {
    if (!existing) return back("google=error&reason=not-linked");
    playerToken = existing.token;
  }
  const session = randomHex(32);
  await db.prepare("INSERT INTO sessions (token_hash,player_token,created,expires) VALUES (?,?,?,?)")
    .bind(await sha256Hex(session), playerToken, now, now + 30 * 24 * 3600).run();
  const cookie = "dondaro_session=" + session + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=" + (30 * 24 * 3600);
  return back("google=" + (st.mode === "link" ? "linked" : "login"), cookie);
}

async function authPlayer(request, db) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  let token = match ? match[1].trim() : "";
  let row = token ? await db.prepare("SELECT * FROM players WHERE token = ?").bind(token).first() : null;
  if (!row) {
    const cookie = getCookie(request, "dondaro_session");
    if (cookie) {
      try {
        await ensureAuthSchema(db);
        const sessHash = await sha256Hex(cookie);
        const sess = await db.prepare("SELECT * FROM sessions WHERE token_hash = ?")
          .bind(sessHash).first();
        if (sess && sess.expires < Math.floor(Date.now() / 1000))
          await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(sessHash).run();
        else if (sess) {
          token = sess.player_token;
          row = await db.prepare("SELECT * FROM players WHERE token = ?").bind(token).first();
        }
      } catch { /* جلسة غير صالحة */ }
    }
  }
  if (!row) return null;
  try {
    const parsedState = JSON.parse(row.state);
    if (!isPlainObject(parsedState)) return null;
    const version = Number.isInteger(parsedState._v) && parsedState._v >= 0
      ? parsedState._v : 0;
    const player = normalizePlayerColumns({
      id: row.id, name: row.name, city: CITY, level: row.level,
      money: row.money, prestige: row.prestige, heat: row.heat,
      google_sub: row.google_sub || null, google_email: row.google_email || null,
      state: parsedState, created: row.created, version,
    });
    return { token, player };
  } catch {
    return null;
  }
}

async function handleRegister(request, db) {
  const d = await readBody(request);
  if (d === null) return errorJson("جسم الطلب مش JSON صالح", 400);
  if (d.name !== undefined && typeof d.name !== "string") return errorJson("الاسم لازم يكون نص", 400);
  // مدينة واحدة: أي city جاية من عميل قديم تُتجاهل ولا ترفض التسجيل.
  const name = (d.name || "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 30);
  if (!name) return errorJson("اكتب اسم الزعيم الأول يا بطل", 400);
  const city = CITY;
  const lang = d.lang === "en" ? "en" : "ar";
  let token = randomHex(24);
  const player = {
    id: randomHex(6),
    name,
    city,
    level: 1,
    money: 10000,
    prestige: 10,
    heat: 0,
    state: { ...newState(), lang },
    created: Math.floor(Date.now() / 1000),
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    const created = await createPlayer(db, token, player);
    if (created.ok) return json({ token, player: pub(player) });
    if (created.code !== "token_conflict") return saveFailureResponse(created);
    token = randomHex(24);
  }
  return errorJson("تعذر إنشاء حساب جديد دلوقتي يا زعيم، حاول تاني", 503,
    { code: "save_unconfirmed" });
}

async function handleAction(request, db, path) {
  const d = await readBody(request);
  if (d === null) return errorJson("جسم الطلب مش JSON صالح", 400);
  const auth = await authPlayer(request, db);
  if (!auth) return errorJson("غير مصرح: سجّل الدخول أولًا", 401);
  const { token, player } = auth;
  normalizePlayerColumns(player);
  const s = player.state;
  ensureXp(s, player.prestige, player.level);
  const xpStart = s.xp;
  let { money, prestige, heat, level } = player;
  prestige = clampPrestige(prestige);
  heat = safeInteger(heat, 0, 0, 100);
  level = normalizePlayerLevel(level);
  const prestigeStart = prestige;
  let power = powerForState(s);
  const powerStart = power;

  // دخل تلقائي بحد تراكم 120 دقيقة: يُسوّى قبل أي إجراء، ومنه فحص
  // كفاية الفلوس، فلا يحتاج اللاعب زر جمع ولا يجمع الدخل بنفسه.
  const now = Math.floor(Date.now() / 1000);
  const incomeSettlement = settleIncome(s, now);
  const ratePerHour = incomeSettlement.rate;
  const gain = incomeSettlement.gain;
  money += gain;
  let dialogue = null;
  let msg = gain ? "دخل متراكم +" + gain.toLocaleString("en-US") + " 💵" : "";

  if (path === "/api/language") {
    if (d.lang !== "ar" && d.lang !== "en") return errorJson("اللغة لازم تكون ar أو en", 400);
    s.lang = d.lang;
    msg = s.lang === "en" ? "Language saved: English" : "اتحفظت اللغة: العربية";
  } else if (path === "/api/upgrade") {
    const b = BUILDINGS.find((x) => x.id === d.building);
    if (!b) return errorJson("مبنى غير معروف", 400);
    const effLevelNow = Math.max(level, levelFromXp(s.xp));
    const buildingLevel = normalizeBuildingLevel(s.buildings[b.id]);
    const eligibility = buildingDevelopmentEligibility(b, effLevelNow, buildingLevel);
    if (!eligibility.eligible) {
      if (eligibility.reason === "max_level")
        return errorJson(b.name + " وصل أعلى مستوى " + (b.max_level || 10) + " يا زعيم لحد التحديث القادم", 400, { code: "building_not_eligible", reason: eligibility.reason });
      if (eligibility.reason === "unlock_not_reached")
        return errorJson(b.name + " مقفول 🔒 — يتفتح عند مستوى " + eligibility.unlock_level + " وانت مستوى " + effLevelNow + "، وما اتخصمش أي حاجة", 400, { code: "building_not_eligible", reason: eligibility.reason });
      return errorJson(b.name + " وظيفته لسه مش منفذة أو تطويره مش مفعّل، فمش مفتوح فعليًا وما اتخصمش أي حاجة", 400, { code: "building_not_eligible", reason: eligibility.reason });
    }
    if (d.pay !== undefined && d.pay !== "money" && d.pay !== "gems")
      return errorJson("طريقة الدفع غير معروفة يا زعيم، اختار فلوس أو جواهر — ما اتخصمش أي حاجة",
        400, { code: "invalid_pay" });
    const cost = 500 * buildingLevel;
    if (d.pay === "gems") {
      const gemCost = buildingLevel * 3;
      if ((s.gems || 0) < gemCost) return errorJson("الجواهر مش كفاية لتسريع تطوير " + b.name + ": محتاج " + gemCost + " 💎 ومعاك " + (s.gems || 0) + " — ما اتخصمش أي حاجة", 400, { need: gemCost, have: s.gems || 0, code: "insufficient_gems" });
      s.gems -= gemCost;
    } else {
      if (money < cost) return errorJson("الفلوس مش كفاية", 400, { need: cost, have: money, code: "insufficient_money" });
      money -= cost;
    }
    s.buildings[b.id] = buildingLevel + 1;
    s.xp += 30;
    prestige += 1; power += 1;
    const skillRank = skillMaxRankForBuilding(s.buildings[b.id]);
    msg = b.name + " بقى مستوى " + s.buildings[b.id] + " 👑 هيبة +1 💪 قوة +1" +
      (s.buildings[b.id] % 2 === 1 && skillRank > 1
        ? " — اتفتحت رتبة مهارة " + skillRank + " لشخصيات المبنى"
        : " — مهارات شخصيات المبنى لحد رتبة " + skillRank);
  } else if (path === "/api/train") {
    const b = BUILDINGS.find((x) => x.id === d.building);
    if (!b) return errorJson("مبنى غير معروف", 400);
    const trainState = buildingState(b, Math.max(level || 1, levelFromXp(s.xp || 0)), s.buildings[b.id] || 1);
    if (!trainState.open) return errorJson(b.name + " مقفول فعليًا، فمفيش تدريب منه وما اتخصمش أي حاجة", 400, { code: "building_not_open", reason: trainState.status });
    if (!b.units.length) {
      return errorJson(b.name + " مفيهوش تجنيد بأعداد يا زعيم — التجنيد والتدريب المجمع للدراجين والمرتزقة بس، والحراس والقناصة وحراس الميناء ومشغلو الاتصالات والهاكر بيقدموا على وظيفة، وباقي الشخصيات فريدة بكروت بس", 400);
    }
    // طلب مجمع واحد: {units:{اسم النوع: العدد}} — أو الصيغة القديمة {count}
    // للنوع الأول في مبنيي الدراجين والمرتزقة بس.
    let wanted = {};
    if (d.units && typeof d.units === "object" && !Array.isArray(d.units)) {
      wanted = d.units;
    } else if (d.count !== undefined) {
      if (typeof d.count !== "number" || !Number.isFinite(d.count)) return errorJson("عدد التدريب لازم يكون رقم", 400);
      wanted = { [b.units[0].name]: d.count };
    } else {
      return errorJson("اختار أعداد الأنواع اللي عاوز تدربها", 400);
    }
    const lines = [];
    let totalCost = 0;
    for (const [name, raw] of Object.entries(wanted)) {
      const unit = b.units.find((u) => u.name === name);
      if (!unit) return errorJson("النوع ده مش بيتدرب في " + b.name + ": " + name, 400);
      if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > 100) {
        return errorJson("عدد " + name + " لازم يكون رقم صحيح من 0 لحد 100", 400);
      }
      if (raw > 0 && (s.buildings[b.id] || 1) < (unit.req || 1)) {
        return errorJson(unit.name + " درجة T" + (unit.tier || 1) + " مقفولة 🔒 — تتفتح عند مستوى مبنى " + unit.req + " وانت مستوى " + (s.buildings[b.id] || 1) + " — ما اتخصمش أي حاجة", 400);
      }
      if (raw > 0) { lines.push({ unit, count: raw }); totalCost += unit.cost * raw; }
    }
    if (!lines.length) return errorJson("اكتب عدد واحد على الأقل قدام أي نوع", 400);
    if (money < totalCost) {
      return errorJson("الفلوس مش كفاية للتدريب كله: محتاج " + totalCost.toLocaleString("en-US") +
        " ومعاك " + money.toLocaleString("en-US") + " — ما اتخصمش أي حاجة", 400, { need: totalCost, have: money, code: "insufficient_money" });
    }
    const wantedCount = lines.reduce((n, x) => n + x.count, 0);
    if (campUsed(s) + wantedCount > campCapacity(s)) {
      return errorJson("سعة المعسكر ممتلئة يا زعيم: عندك " + campUsed(s) + " من " + campCapacity(s) + " — طوّر نادي الدراجين أو مجمع المرتزقة لتوسيع السعة — ما اتخصمش أي حاجة", 400);
    }
    money -= totalCost;
    s.xp += wantedCount * 2;
    power += Math.min(5, Math.max(1, Math.floor(lines.reduce((n,x)=>n+x.count*(x.unit.power||1),0) / 20)));
    for (const { unit, count } of lines) s.troops[unit.name] = (s.troops[unit.name] || 0) + count;
    msg = "بدأ التدريب في " + b.name + ": " +
      lines.map(({ unit, count }) => count + " " + unit.name).join(" + ") +
      " بتكلفة " + totalCost.toLocaleString("en-US") + " 💵";
  } else if (path === "/api/dispatch") {
    const b = BUILDINGS.find((x) => x.id === d.building);
    if (!b || !b.units.length) return errorJson("المهمة للدراجين والمرتزقة بس بعد التجنيد يا زعيم", 400);
    if (s.dispatch && s.dispatch.ends_at > Math.floor(Date.now() / 1000)) return errorJson("في مهمة شغالة بالفعل يا زعيم، استنى تخلص", 400);
    if (s.dispatch) return errorJson("في نتيجة مهمة خلصت ولسه ما استلمتهاش يا زعيم، استلمها الأول قبل مهمة جديدة", 400);
    // توزيع أنواع القوات المشاركة محفوظ في سجل المهمة، والقوات تتخصم
    // من المتاح فورًا فما ينفعش تستخدمها في مهمة تانية قبل عودتها.
    const units = {};
    for (const u of b.units) if ((s.troops[u.name] || 0) > 0) units[u.name] = s.troops[u.name];
    const owned = Object.values(units).reduce((n, v) => n + v, 0);
    if (!owned) return errorJson("جنّد قوات الأول وبعدين دوس تنفيذ في مهمة يا زعيم", 400);
    for (const [name, count] of Object.entries(units)) {
      s.troops[name] -= count;
      if (s.troops[name] <= 0) delete s.troops[name];
    }
    const nowSec2 = Math.floor(Date.now() / 1000);
    s.dispatch = { building: b.id, troops: owned, units, started_at: nowSec2, ends_at: nowSec2 + 300, outside: b.id === "mercenaries" };
    s.xp += 10;
    msg = "القوات اتحركت من " + b.name + " في مهمة ⚔️ " + owned + " فرد، والنتيجة بعد 5 دقائق";
  } else if (path === "/api/dispatch-claim") {
    if (!s.dispatch) return errorJson("مفيش مهمة منفذة يا زعيم", 400);
    if (s.dispatch.ends_at > Math.floor(Date.now() / 1000)) return errorJson("المهمة لسه شغالة يا زعيم", 400);
    const dsp = s.dispatch;
    // مهام قديمة قبل حفظ التوزيع: القوات ما اتخصمتش وقت الإرسال،
    // فتتخصم هنا من المتاح بنفس التوزيع التناسبي قبل الإرجاع.
    let units = dsp.units && typeof dsp.units === "object" ? { ...dsp.units } : null;
    if (!units) {
      const b = BUILDINGS.find((x) => x.id === dsp.building);
      units = {};
      let left = dsp.troops || 0;
      for (const u of (b ? b.units : [])) {
        const take = Math.min(left, s.troops[u.name] || 0);
        if (take > 0) { units[u.name] = take; s.troops[u.name] -= take; if (s.troops[u.name] <= 0) delete s.troops[u.name]; left -= take; }
      }
    }
    const total = Object.values(units).reduce((n, v) => n + v, 0);
    const injured = Math.min(total, Math.max(0, Math.floor(total * 0.1)));
    const injuredByType = splitInjured(units, injured);
    s.hospital_units = s.hospital_units || {};
    let returned = 0;
    for (const [name, count] of Object.entries(units)) {
      const hurt = injuredByType[name] || 0;
      const back = count - hurt;
      if (back > 0) { s.troops[name] = (s.troops[name] || 0) + back; returned += back; }
      if (hurt > 0) s.hospital_units[name] = (s.hospital_units[name] || 0) + hurt;
    }
    s.hospital_injured = (s.hospital_injured || 0) + injured;
    const reward = 200 + total * 20;
    money += reward; prestige += 1;
    msg = "المهمة خلصت يا زعيم: مكافأة " + reward.toLocaleString("en-US") + " 💵 وهيبة +1، رجع " + returned + " فرد، والمصابين " + injured + " دخلوا المستشفى";
    dialogue = { from: "نتيجة المهمة", reply: msg, effects: { money: reward, prestige: 1, injured } };
    s.counters = s.counters || {}; s.counters.dispatch_claims = safeInteger(s.counters.dispatch_claims, 0, 0, null) + 1;
    s.dispatch = null;
  } else if (path === "/api/chapter-mission") {
    s.chapter = s.chapter || {}; s.chapter.claimed = s.chapter.claimed || [];
    if (d.action === "takeover") {
      if (s.chapter.takeover) return errorJson("مجمع الدراجين بقى بتاعك خلاص يا زعيم", 400);
      if (!s.chapter.claimed.includes("palace2") || !s.chapter.claimed.includes("train20")) {
        return errorJson("لسه بدري على الاستيلاء يا زعيم: خلّص مرحلة تطوير القصر ومرحلة تدريب 20 فرد واستلم مكافآتهم الأول، وبعدين نهاجم مجمع الدراجين", 400);
      }
      const ch = d.choice;
      const outcomes = [
        { prestige: 3, loyalty: 3, money: -1000, heat: 0, power: 1,
          boss: "أنا جاي آخد المجمع ده تحت حمايتي.. اللي معايا يكسب، واللي ضدي يخسر مكانه.",
          reply: "كلامك وصل يا زعيم.. الدراجين معاك والمجمع تحت رايتك.",
          msg: "استوليت على مجمع الدراجين بالتفاوض: هيبة +3، ولاء +3" },
        { prestige: 5, loyalty: 0, money: 0, heat: 6, power: 2,
          boss: "المجمع ده من النهاردة بتاعي.. اللي يعترض يواجهني.",
          reply: "محدش يقدر يعترض عليك يا زعيم.. المجمع أوامرك.",
          msg: "استوليت على مجمع الدراجين بالتهديد: هيبة +5، قوة +2، حرارة +6" },
        { prestige: 2, loyalty: 2, money: -3000, heat: -3, power: 1, gems: 5,
          boss: "هشتري المجمع كله بسعر يرضيكم.. وكل واحد يفضل في مكانه تحت إيدي.",
          reply: "صفقة الزعماء الكبار يا زعيم.. المجمع والرجالة بقوا بتوعك.",
          msg: "اشتريت مجمع الدراجين: هيبة +2، ولاء +2، جواهر +5" }];
      if (!Number.isInteger(ch) || ch < 0 || ch >= outcomes.length) return errorJson("اختيار غير صالح", 400);
      const eff = outcomes[ch];
      if (money + (eff.money || 0) < 0) return errorJson("الفلوس مش كفاية للاختيار ده — ما اتخصمش أي حاجة", 400, { need: -(eff.money || 0), have: money, code: "insufficient_money" });
      prestige += eff.prestige; power += eff.power; heat = Math.max(0, heat + eff.heat);
      money = Math.max(0, money + eff.money);
      s.loyalty = Math.max(0, Math.min(100, (s.loyalty || 50) + eff.loyalty));
      s.gems = (s.gems || 0) + (eff.gems || 0);
      s.chapter.takeover = ch + 1;
      s.xp += 80;
      msg = eff.msg;
      dialogue = { from: "روكو", boss: eff.boss, reply: eff.reply,
        effects: { prestige: eff.prestige, power: eff.power, heat: eff.heat, money: eff.money, loyalty: eff.loyalty, gems: eff.gems || 0 } };
    } else if (d.action === "decision") {
      const m = CHAPTER_MISSIONS.find((x) => x.id === d.id && x.type === "decision");
      if (!m || !DECISION_MISSIONS[m.id]) return errorJson("مهمة قرار غير معروفة", 400);
      s.chapter.decisions = s.chapter.decisions || {};
      if (s.chapter.decisions[m.id]) return errorJson("المهمة دي اتحسمت خلاص يا زعيم، كمّل اللي بعدها", 400);
      const decisionBuilding = BUILDINGS.find((b) => b.id === m.building);
      const decisionLevel = Math.max(level || 1, levelFromXp(s.xp || 0));
      if (decisionBuilding && !buildingState(decisionBuilding, decisionLevel, (s.buildings || {})[decisionBuilding.id]).open) {
        return errorJson("مهمة " + decisionBuilding.name + " تبدأ بعد فتح المبنى وتفعيل وظيفته يا زعيم", 400);
      }
      const prev = CHAPTER_MISSIONS.slice(0, CHAPTER_MISSIONS.indexOf(m));
      if (prev.some((x) => {
        const b = BUILDINGS.find((building) => building.id === x.building);
        return !s.chapter.claimed.includes(x.id) && (!b || buildingState(b, decisionLevel, (s.buildings || {})[b.id]).open);
      })) {
        return errorJson("لسه بدري على «" + m.title + "» يا زعيم: خلّص المهام اللي قبلها واستلم مكافآتها الأول", 400);
      }
      const outcomes = DECISION_MISSIONS[m.id].outcomes;
      const ch = d.choice;
      if (!Number.isInteger(ch) || ch < 0 || ch >= outcomes.length) return errorJson("اختيار غير صالح", 400);
      const eff = outcomes[ch];
      if (money + (eff.money || 0) < 0) return errorJson("الفلوس مش كفاية للاختيار ده — ما اتخصمش أي حاجة", 400, { need: -(eff.money || 0), have: money, code: "insufficient_money" });
      prestige += eff.prestige; power += eff.power || 0; heat = Math.max(0, heat + (eff.heat || 0));
      money = Math.max(0, money + (eff.money || 0));
      s.loyalty = Math.max(0, Math.min(100, (s.loyalty || 50) + (eff.loyalty || 0)));
      s.gems = (s.gems || 0) + (eff.gems || 0);
      s.chapter.decisions[m.id] = ch + 1;
      s.xp += 80 + 20 * CHAPTER_MISSIONS.indexOf(m);
      msg = eff.msg + " — استلم مكافأة المهمة من الشريط تحت 🎁";
      dialogue = { from: DECISION_MISSIONS[m.id].from, boss: eff.boss, reply: eff.reply,
        effects: { prestige: eff.prestige, power: eff.power || 0, heat: eff.heat || 0, money: eff.money || 0, loyalty: eff.loyalty || 0, gems: eff.gems || 0 } };
    } else if (typeof d.id === "string" && (d.id.startsWith("gen-") || d.id.startsWith("linked-") || d.id.startsWith("pending-"))) {
      const ctx = { level:Math.max(level || 1, levelFromXp(s.xp || 0)), prestige:prestigeStart,
        power:powerStart, loyalty:s.loyalty, heat, money };
      sanitizeStoredBuildingMissions(s, ctx);
      const pendingIndex = (s.chapter.pending_mission_rewards || [])
        .findIndex((x) => x.id === d.id || x.source_id === d.id);
      if (pendingIndex >= 0) {
        const checkedPending = canonicalPendingMissionReward(
          s.chapter.pending_mission_rewards[pendingIndex]);
        if (!checkedPending.ok)
          return errorJson("المكافأة المحفوظة محتاجة مراجعة يا زعيم، وهي محفوظة وما ضاعتش",
            409, { code: "pending_reward_quarantined", reason: checkedPending.reason });
        const pending = s.chapter.pending_mission_rewards.splice(pendingIndex, 1)[0];
        if (pending.kind === "generated") {
          s.chapter.generated_seq = Math.max(s.chapter.generated_seq || 0, pending.seq || 0);
          recordBuildingMissionCompletion(s, pending.building, pending.seq || 0, pending.target);
        }
        money += pending.reward.money; s.gems = (s.gems || 0) + pending.reward.gems;
        prestige += pending.reward.prestige; s.xp += pending.kind === "linked" ? 60 : 70;
        msg = "مكافأة «" + pending.title + "»: +" + pending.reward.money.toLocaleString("en-US") +
          " 💵 و+" + pending.reward.gems + " 💎 وهيبة +" + pending.reward.prestige + " 👑";
      } else if (CHAPTER_MISSIONS.some((x) => {
        const b = BUILDINGS.find((building) => building.id === x.building);
        return !s.chapter.claimed.includes(x.id) && (!b || buildingState(b, ctx.level, (s.buildings || {})[b.id]).open);
      })) {
        return errorJson("خلّص مهام الفصول الأول يا زعيم، وبعدها المهام المستمرة تتفتح", 400);
      } else if (d.id.startsWith("linked-")) {
        const stored = s.chapter.linked_mission;
        const m = linkedMissionView(s, stored, ctx);
        if (!m || m.id !== d.id) return errorJson("المهمة المرتبطة دي مش هي الحالية يا زعيم", 400);
        if (!m.done) return errorJson("المهمة المرتبطة لسه ما خلصتش يا زعيم: نفّذها من مكانها الأول", 400);
        s.chapter.linked_mission = null;
        money += m.reward.money; s.gems = (s.gems || 0) + m.reward.gems;
        prestige += m.reward.prestige; s.xp += 60;
        msg = "مكافأة «" + m.title + "»: +" + m.reward.money.toLocaleString("en-US") +
          " 💵 و+" + m.reward.gems + " 💎 وهيبة +" + m.reward.prestige + " 👑 — المهمة الجاية اتحسبت بالترتيب الذكي";
      } else {
        if (s.chapter.linked_mission) return errorJson("في مهمة مرتبطة مفتوحة يا زعيم، خلّصها الأول", 400);
        const m = generatedMissionView(s, ctx, s.chapter.generated_mission);
        if (!m || m.id !== d.id) return errorJson("المهمة المستمرة اتحدثت بالترتيب الذكي يا زعيم، حدّث الشاشة وشوف الحالية", 400);
        if (!m.done) return errorJson("المهمة لسه ما خلصتش يا زعيم: طوّر المبنى لمستوى " + m.target + " الأول", 400);
        s.chapter.generated_seq = m.seq;
        recordBuildingMissionCompletion(s, m.building, m.seq, m.target);
        s.chapter.generated_mission = null;
        const counter = (m.building === "bikers" || m.building === "mercenaries")
          ? "dispatch_claims" : "char_missions_total";
        const baseline = linkedCounterValue(s, counter);
        s.chapter.linked_mission = { seq:m.seq, building:m.building, level:m.target, counter, baseline };
        money += m.reward.money; s.gems = (s.gems || 0) + m.reward.gems;
        prestige += m.reward.prestige; s.xp += 70;
        msg = "مكافأة «" + m.title + "»: +" + m.reward.money.toLocaleString("en-US") +
          " 💵 و+" + m.reward.gems + " 💎 وهيبة +" + m.reward.prestige + " 👑 — اتفتحت مهمة مرتبطة: " + m.linked_mission;
      }
    } else {
      const m = CHAPTER_MISSIONS.find((x) => x.id === d.id);
      if (!m) return errorJson("مهمة غير معروفة", 400);
      const missionBuilding = BUILDINGS.find((b) => b.id === m.building);
      const effLevelNow = Math.max(level || 1, levelFromXp(s.xp || 0));
      if (missionBuilding && !buildingState(missionBuilding, effLevelNow, (s.buildings || {})[missionBuilding.id]).open) {
        return errorJson("مهمة " + missionBuilding.name + " تبدأ بعد فتح المبنى وتفعيل وظيفته يا زعيم", 400);
      }
      if (s.chapter.claimed.includes(m.id)) return errorJson("مكافأة المهمة دي اتاخدت قبل كده يا زعيم", 400);
      const prev = CHAPTER_MISSIONS.slice(0, CHAPTER_MISSIONS.indexOf(m));
      if (prev.some((x) => {
        const b = BUILDINGS.find((building) => building.id === x.building);
        return !s.chapter.claimed.includes(x.id) && (!b || buildingState(b, effLevelNow, (s.buildings || {})[b.id]).open);
      })) {
        return errorJson("المكافآت بالترتيب يا زعيم: استلم مكافأة المرحلة اللي قبلها الأول", 400);
      }
      if (missionProgress(s, m) < m.target) return errorJson("المهمة لسه ما خلصتش يا زعيم: تقدمك " + missionProgress(s, m) + " من " + m.target, 400);
      const reward = missionReward(m);
      s.chapter.claimed.push(m.id);
      money += reward.money; s.gems = (s.gems || 0) + reward.gems;
      s.xp += 50 + 25 * CHAPTER_MISSIONS.indexOf(m);
      prestige += reward.prestige;
      msg = "مكافأة مهمة «" + m.title + "» (مرحلة " + m.stage + " — " + m.difficulty + "): +" +
        reward.money.toLocaleString("en-US") + " 💵 و+" + reward.gems + " 💎 وهيبة +" + reward.prestige + " 👑";
    }
  } else if (path === "/api/scenario") {
    const sc = SCENARIOS[safeInteger(s.scenario, 0, 0, null) % SCENARIOS.length];
    const ch = d.choice;
    if (typeof ch !== "number" || !Number.isInteger(ch) || ch < 0 || ch >= sc.choices.length) {
      return errorJson("اختيار غير صالح", 400);
    }
    const eff = sc.effects[ch];
    const effPower = decisionPowerDelta(eff);
    prestige = prestige + (eff.prestige || 0);
    power += effPower;
    heat = Math.max(0, heat + (eff.heat || 0));
    money = Math.max(0, money + (eff.money || 0));
    s.loyalty = Math.max(0, Math.min(100, (s.loyalty || 50) + (eff.loyalty || 0)));
    msg = eff.msg;
    dialogue = { from: sc.from, boss: eff.boss || sc.choices[ch], reply: eff.reply || eff.msg,
      effects: { prestige: eff.prestige || 0, power: effPower, heat: eff.heat || 0, money: eff.money || 0, loyalty: eff.loyalty || 0 } };
    s.flags = s.flags || {}; s.relations = s.relations || {};
    if (sc.id === 3) s.flags[["wise_respected", "wise_rejected", "wise_killed"][ch]] = true;
    if (sc.id === 4) s.flags[["betrayal_confronted", "betrayal_watched", "betrayal_forgiven"][ch]] = true;
    if (sc.id === 5) s.relations.rivals = (s.relations.rivals || 0) + [10, -5, -15][ch];
    if (sc.id === 8) s.relations.casino_partner = ch === 0 ? 10 : -10;
    s.scenario = safeInteger(s.scenario, 0, 0, null) + 1;
    s.xp += 25;
  } else if (path === "/api/bribe") {
    if (heat <= 0) return errorJson("حرارة الشرطة صفر أصلًا يا زعيم، مفيش داعي لرشوة — ما اتخصمش أي حاجة", 400);
    if (money < 1500) return errorJson("الفلوس مش كفاية للرشوة", 400, { need: 1500, have: money, code: "insufficient_money" });
    money -= 1500;
    heat = Math.max(0, heat - 10);
    msg = "الرشوة وصلت، حرارة الشرطة نزلت 10 نقاط";
  } else if (path === "/api/buy-item") {
    const item = ITEMS.find((x) => x.id === d.item);
    if (!item) return errorJson("المقتنى ده مش موجود", 400);
    normalizeItemsState(s);
    if (s.items.includes(item.id)) return errorJson(item.name + " عندك بالفعل يا زعيم، ما اتخصمش أي حاجة", 400);
    if (d.pay !== undefined && d.pay !== "money" && d.pay !== "gems")
      return errorJson("طريقة الدفع غير معروفة يا زعيم، اختار فلوس أو جواهر — ما اتخصمش أي حاجة",
        400, { code: "invalid_pay" });
    const effLevelNow = Math.max(level, levelFromXp(s.xp));
    if (effLevelNow < item.unlock_level)
      return errorJson(item.name + " مقفولة 🔒 — تتفتح عند مستوى لاعب " + item.unlock_level +
        " وانت مستوى " + effLevelNow + "، وما اتخصمش أي حاجة", 400,
        { code: "item_locked", unlock_level: item.unlock_level, level: effLevelNow });
    const gemPrice = item.gem_price || null;
    if (d.pay === "gems") {
      if (!gemPrice) return errorJson(item.name + " شراؤها بالفلوس بس يا زعيم، الجواهر للهليكوبتر واليخت والطيارة بس — ما اتخصمش أي حاجة", 400, { code: "gems_not_accepted" });
      if ((s.gems || 0) < gemPrice) return errorJson("الجواهر مش كفاية لـ" + item.name + ": تمنها " + gemPrice + " 💎 ومعاك " + (s.gems || 0) + " — ما اتخصمش أي حاجة", 400, { need: gemPrice, have: s.gems || 0, code: "insufficient_gems" });
      s.gems -= gemPrice;
    } else {
      if (money < item.price) return errorJson("الفلوس مش كفاية لـ" + item.name + ": تمنها " + item.price.toLocaleString("en-US") +
        " ومعاك " + money.toLocaleString("en-US") + " — ما اتخصمش أي حاجة", 400, { need: item.price, have: money, code: "insufficient_money" });
      money -= item.price;
    }
    const award = awardItemPrestige(s, "buy:" + item.id, item.prestige, "شارة شراء " + item.name);
    prestige += award.prestige;
    s.xp += 40;
    s.items.push(item.id);
    s.item_levels[item.id] = 1;
    normalizeItemsState(s);
    msg = "مبروك يا زعيم! " + item.name + " نزلت في مقتنياتك مستوى 1/" + item.max_level +
      (award.prestige ? " 👑 هيبة +" + award.prestige : " 👑 وصلت حد هيبة المقتنيات +" + ITEM_PRESTIGE_CAP) +
      (award.gems ? " وخدت " + award.badge + " و+" + award.gems + " 💎 بدل الهيبة" : "");
  } else if (path === "/api/upgrade-item") {
    const item = ITEMS.find((x) => x.id === d.item);
    if (!item) return errorJson("المقتنى ده مش موجود", 400);
    normalizeItemsState(s);
    if (d.pay !== undefined && d.pay !== "money")
      return errorJson("تطوير المقتنيات بالفلوس بس يا زعيم، حتى لو اشتريتها بالجواهر — ما اتخصمش أي حاجة",
        400, { code: "upgrade_money_only" });
    if (!s.items.includes(item.id)) return errorJson(item.name + " لسه مش من مقتنياتك يا زعيم، اشتريها من المتجر الأول", 400);
    const lvl = s.item_levels[item.id] || 1;
    if (lvl > item.max_level)
      return errorJson(item.name + " عندك مستوى إرثي " + lvl + "/" + item.max_level +
        " يا زعيم، محفوظ كامل ومفيش تطوير جديد لحد ما الحد يرتفع فوق مستواك — ما اتخصمش أي حاجة",
        400, { code: "item_legacy_level", level: lvl, max_level: item.max_level });
    if (lvl >= item.max_level) return errorJson(item.name + " وصلت أعلى مستوى " + item.max_level + " يا زعيم", 400,
      { code: "item_max_level", level: lvl, max_level: item.max_level });
    const cost = item.upgrade_costs[lvl - 1];
    if (money < cost) {
      return errorJson("الفلوس مش كفاية لتطوير " + item.name + ": محتاج " + cost.toLocaleString("en-US") +
        " ومعاك " + money.toLocaleString("en-US") + " — ما اتخصمش أي حاجة", 400, { need: cost, have: money, code: "insufficient_money" });
    }
    money -= cost;
    s.xp += 20;
    s.item_levels[item.id] = lvl + 1;
    const milestone = item.milestone_prestige[lvl + 1] || 0;
    const award = awardItemPrestige(s, "upgrade:" + item.id + ":" + (lvl + 1), milestone,
      "شارة " + item.name + " مستوى " + (lvl + 1));
    prestige += award.prestige;
    normalizeItemsState(s);
    msg = "⬆️ " + item.name + " بقت مستوى " + (lvl + 1) + "/" + item.max_level +
      (award.prestige ? " 👑 هيبة +" + award.prestige : milestone ? " 👑 وصلت حد هيبة المقتنيات +" + ITEM_PRESTIGE_CAP : " من غير هيبة إضافية في المستوى ده") +
      (award.gems ? " وخدت " + award.badge + " و+" + award.gems + " 💎 بدل الهيبة" : "");
  } else if (path === "/api/reward") {
    const ch = CHARACTERS.find((x) => x.id === d.character);
    if (!ch) return errorJson("الشخصية دي مش من العائلة", 400);
    if (ch.id === "don") return errorJson("الزعيم ما يمنحش نفسه مكافأة يا زعيم — دخله بيزيد تلقائيًا في عداد الدخل", 400);
    if (money < REWARD_COST) {
      return errorJson("الفلوس مش كفاية لمكافأة " + ch.name + ": محتاج " + REWARD_COST.toLocaleString("en-US") +
        " ومعاك " + money.toLocaleString("en-US") + " — ما اتخصمش أي حاجة", 400, { need: REWARD_COST, have: money, code: "insufficient_money" });
    }
    money -= REWARD_COST;
    prestige += 1; power += 1; s.loyalty = Math.min(100, (s.loyalty || 50) + 1);
    s.rewards = s.rewards || {};
    s.rewards[ch.id] = (s.rewards[ch.id] || 0) + 1;
    s.xp += 10;
    msg = "🎁 منحت " + ch.name + " مكافأة " + REWARD_COST.toLocaleString("en-US") +
      " 💵 — الولاء زاد والهيبة +1 والقوة +1 (مكافآته: " + s.rewards[ch.id] + ")";
  } else if (path === "/api/upgrade-skill") {
    const ch = CHARACTERS.find((x) => x.id === d.character);
    if (!ch) return errorJson("الشخصية دي مش من العائلة", 400);
    const branch = d.branch;
    if (![0, 1].includes(branch)) return errorJson("اختار مهارة واحدة من الاتنين يا زعيم", 400);
    const rec = skillRecord(s, ch.id);
    if (rec.branch !== null && rec.branch !== branch) {
      return errorJson(ch.name + " اختار أسلوب «" + SKILL_TREES[ch.id][rec.branch][0] + "» خلاص يا زعيم، الشجرة دي ثابتة", 400);
    }
    if (rec.rank >= SKILL_MAX_RANK) return errorJson(ch.name + " وصل أعلى رتبة مهارة " + SKILL_MAX_RANK + " يا زعيم", 400);
    const nextRank = rec.rank + 1;
    const view = skillView(s, ch);
    if (view.building_level < view.required_building_level) {
      return errorJson("مهارة " + ch.name + " رتبة " + nextRank + " تتفتح لما " + view.building_name +
        " يوصل مستوى " + view.required_building_level + " (هو دلوقتي مستوى " + view.building_level + ") — طوّر المبنى الأول يا زعيم", 400,
        { code: "skill_locked", building: view.building, required_building_level: view.required_building_level });
    }
    if (d.pay !== undefined && d.pay !== "money" && d.pay !== "gems")
      return errorJson("طريقة الدفع غير معروفة يا زعيم، اختار فلوس أو جواهر — ما اتخصمش أي حاجة",
        400, { code: "invalid_pay" });
    const cost = skillCost(nextRank);
    const gemCost = nextRank * 5;
    if (d.pay === "gems") {
      if ((s.gems || 0) < gemCost) return errorJson("الجواهر مش كفاية لتطوير مهارة " + ch.name + ": محتاج " + gemCost + " 💎 ومعاك " + (s.gems || 0) + " — ما اتخصمش أي حاجة", 400, { need: gemCost, have: s.gems || 0, code: "insufficient_gems" });
      s.gems -= gemCost;
    } else if (money < cost) {
      return errorJson("الفلوس مش كفاية لتطوير مهارة " + ch.name + ": محتاج " + cost.toLocaleString("en-US") +
        " ومعاك " + money.toLocaleString("en-US") + " — ما اتخصمش أي حاجة", 400,
        { need: cost, have: money, code: "insufficient_money" });
    }
    if (d.pay !== "gems") money -= cost;
    s.char_skills[ch.id] = { branch, rank: nextRank };
    s.xp += 30;
    const pGain = nextRank >= 3 ? 2 : 1;
    const powerGain = nextRank >= 3 ? 3 : 2;
    prestige += pGain; power += powerGain;
    s.loyalty = Math.min(100, (s.loyalty || 50) + 1);
    s.char_prestige = s.char_prestige || {};
    s.char_prestige[ch.id] = (s.char_prestige[ch.id] || 0) + pGain;
    msg = "🌳 " + ch.name + " طوّر مهارة «" + SKILL_TREES[ch.id][branch][0] + "» لرتبة " + nextRank +
      " — أسلوبه وحواراته ونتائجه اتغيروا، 👑 هيبة الزعيم +" + pGain + " 💪 وقوته +" + powerGain;
  } else if (path === "/api/promote") {
    const ch = CHARACTERS.find((x) => x.id === d.character);
    if (!ch) return errorJson("الشخصية دي مش من العائلة", 400);
    s.char_levels = s.char_levels || {};
    const lvl = s.char_levels[ch.id] || 1;
    if (lvl >= 10) return errorJson(ch.name + " وصل أعلى مستوى 10 يا زعيم", 400);
    const cost = 1000 * lvl;
    if (money < cost) return errorJson("الفلوس مش كفاية لترقية " + ch.name + ": محتاج " + cost.toLocaleString("en-US") + " ومعاك " + money.toLocaleString("en-US") + " — ما اتخصمش أي حاجة", 400, { need: cost, have: money, code: "insufficient_money" });
    money -= cost; s.char_levels[ch.id] = lvl + 1;
    s.xp += 25;
    const pGain = lvl % 3 === 0 ? 2 : 1;
    prestige += pGain; power += 2;
    s.char_prestige = s.char_prestige || {}; s.char_prestige[ch.id] = (s.char_prestige[ch.id] || 0) + pGain;
    msg = "⬆️ اترقى " + ch.name + " لمستوى " + (lvl + 1) + " 👑 هيبة الزعيم +" + pGain + " 💪 وقوته +2";
  } else if (path === "/api/char-mission") {
    const ch = CHARACTERS.find((x) => x.id === d.character);
    if (!ch) return errorJson("الشخصية دي مش من العائلة", 400);
    s.char_levels = s.char_levels || {}; s.char_missions = s.char_missions || {};
    const last = s.char_missions[ch.id] || 0;
    const wait = 3600 - (now - last);
    if (last && wait > 0) return errorJson(ch.name + " لسه راجع من مهمة يا زعيم، استنى " + Math.ceil(wait / 60) + " دقيقة", 400);
    const lvl = s.char_levels[ch.id] || 1;
    const reward = 600 + 200 * lvl;
    const pGain = Math.min(3, (ch.prestige || 1) + Math.floor((lvl - 1) / 4));
    money += reward; prestige += pGain; power += 1; s.char_missions[ch.id] = now;
    s.counters = s.counters || {}; s.counters.char_missions_total = safeInteger(s.counters.char_missions_total, 0, 0, null) + 1;
    s.xp += 20;
    s.char_prestige = s.char_prestige || {};
    s.char_prestige[ch.id] = (s.char_prestige[ch.id] || 0) + pGain;
    msg = "🎯 " + ch.name + " نفّذ مهمة خاصة: " + ch.mission + " — المكافأة +" + reward.toLocaleString("en-US") + " 💵 وهيبة الزعيم +" + pGain + " 👑 وقوته +1 💪";
  } else if (path === "/api/char-dialogue") {
    const ch = CHARACTERS.find((x) => x.id === d.character);
    if (!ch || !DIALOGUE_LIBRARY[ch.id]) return errorJson("الشخصية دي مش من العائلة", 400);
    const chIdx = d.choice;
    if (![0, 1, 2].includes(chIdx)) return errorJson("اختيار رد غير صالح", 400);
    s.char_dialogues = s.char_dialogues || {};
    const last = s.char_dialogues[ch.id] || 0;
    const wait = DIALOGUE_COOLDOWN_SECONDS - (now - last);
    if (last && wait > 0) return errorJson("اتكلمت مع " + ch.name + " قريب يا زعيم، الحوار الجاي بعد " + Math.ceil(wait / 60) + " دقيقة", 400);
    const found = dialogueEffect(s, ch.id, chIdx);
    if (!found) return errorJson("مفيش حوار متاح دلوقتي يا زعيم", 400);
    if (d.dialogue_id !== undefined && d.dialogue_id !== found.view.id) {
      return errorJson("الحوار ده اتحسم خلاص يا زعيم، حدّث الشاشة وشوف الرسالة الحالية", 400);
    }
    const eff = found.eff;
    s.char_dialogues[ch.id] = now;
    s.char_dialogue_seq = s.char_dialogue_seq || {};
    if (!found.view.betrayal) s.char_dialogue_seq[ch.id] = (s.char_dialogue_seq[ch.id] || 0) + 1;
    s.flags = s.flags || {};
    if (eff.flag) s.flags[eff.flag] = true;
    if (found.view.betrayal) s.flags["betrayal_" + ch.id] = true;
    s.dialogue_done = s.dialogue_done || {}; s.dialogue_done[found.view.id] = chIdx;
    s.xp += 25;
    prestige += eff.prestige || 0;
    power += eff.power || 0;
    heat = Math.max(0, heat + (eff.heat || 0));
    money = Math.max(0, money + (eff.money || 0));
    s.loyalty = Math.max(0, Math.min(100, (s.loyalty || 50) + (eff.loyalty || 0)));
    s.char_prestige = s.char_prestige || {};
    if ((eff.prestige || 0) > 0) s.char_prestige[ch.id] = (s.char_prestige[ch.id] || 0) + eff.prestige;
    msg = "💬 " + eff.msg;
    dialogue = { from: found.view.from, title: found.view.title, boss: eff.boss, reply: eff.reply,
      effects: { prestige: eff.prestige || 0, power: eff.power || 0, heat: eff.heat || 0, money: eff.money || 0, loyalty: eff.loyalty || 0 } };
  } else if (path === "/api/level-dialogue") {
    const view = levelDialogueFor(s, prestigeStart, heat);
    if (view.completed) return errorJson("خلصت حوارات المستويات كلها يا زعيم", 400);
    if (d.id ? d.id !== view.id : d.level !== view.level) return errorJson("حوار المستوى ده اتحسم أو لسه دوره ما جاش يا زعيم", 400);
    const idx = d.choice;
    if (![0, 1, 2].includes(idx)) return errorJson("اختيار رد غير صالح", 400);
    const row = view.branch !== undefined ? CONDITIONAL_BRANCHES[view.branch].slice(1)
      : view.variant === "expanded" ? EXPANDED_LEVEL_DIALOGUES[view.level - 1]
      : LEVEL_DIALOGUES[view.level - 1];
    const c = row[6][idx];
    const eff = { prestige: c[3], money: c[4], heat: c[5], loyalty: c[6], power: c[7], boss: c[1], reply: c[2] };
    eff.msg = dialogueResultMsg(view.title, eff);
    if (view.branch !== undefined) {
      s.conditional_branch_done = s.conditional_branch_done || {};
      s.conditional_branch_done[view.branch] = idx;
    } else {
      s.level_dialogue_done = s.level_dialogue_done || {};
      s.level_dialogue_done[view.variant === "expanded" ? "x" + view.level : view.level] = idx;
    }
    prestige += eff.prestige; power += eff.power;
    heat = Math.max(0, heat + eff.heat);
    money = Math.max(0, money + eff.money);
    s.loyalty = Math.max(0, Math.min(100, (s.loyalty || 50) + eff.loyalty));
    s.xp += 40;
    msg = "💬 " + eff.msg;
    dialogue = { from: view.from, title: view.title, boss: eff.boss, reply: eff.reply,
      effects: { prestige: eff.prestige, power: eff.power, heat: eff.heat, money: eff.money, loyalty: eff.loyalty } };
  } else if (path === "/api/challenge") {
    const nowSec = now;
    const view = challengeFor(s, prestigeStart, nowSec);
    if (!view.available) {
      return errorJson("التحدي الجاي بعد " + Math.ceil(view.next_in_seconds / 60) + " دقيقة يا زعيم", 400);
    }
    if (d.challenge_id !== undefined && d.challenge_id !== view.id) {
      return errorJson("التحدي ده اتحسم خلاص يا زعيم، حدّث الشاشة", 400);
    }
    const ch = CHALLENGES[view.tier].find((x) => x.id === view.id);
    const idx = d.choice;
    if (typeof idx !== "number" || !Number.isInteger(idx) || idx < 0 || idx >= ch.choices.length) {
      return errorJson("اختيار غير صالح", 400);
    }
    const eff = ch.effects[idx];
    const effPower = decisionPowerDelta(eff);
    prestige += eff.prestige || 0;
    power += effPower;
    heat = Math.max(0, heat + (eff.heat || 0));
    money = Math.max(0, money + (eff.money || 0));
    s.loyalty = Math.max(0, Math.min(100, (s.loyalty || 50) + (eff.loyalty || 0)));
    msg = "⚔️ " + eff.msg;
    dialogue = { from: ch.from, title: ch.title, boss: eff.boss || ch.choices[idx],
      reply: eff.reply || eff.msg,
      effects: { prestige: eff.prestige || 0, power: effPower, heat: eff.heat || 0,
        money: eff.money || 0, loyalty: eff.loyalty || 0 } };
    s.challenge_seq = (s.challenge_seq || 0) + 1;
    s.xp += 30;
    s.challenge_next_at = nowSec + CHALLENGE_COOLDOWN_SECONDS;
  } else if (path === "/api/applicant") {
    const role = APPLICANT_ROLES.find((x) => x.id === d.role);
    if (!role) return errorJson("وظيفة غير معروفة يا زعيم", 400);
    if (d.decision !== "accept" && d.decision !== "reject") {
      return errorJson("القرار لازم يكون قبول أو رفض", 400);
    }
    const view = applicantView(s, role, now);
    if (!view.pending) {
      return errorJson("لسه مفيش متقدم جديد لوظيفة " + role.title + " يا زعيم، المتقدم اللي بعده بعد " +
        Math.ceil(view.next_in_seconds / 60) + " دقيقة", 400);
    }
    if (d.applicant_id !== undefined && d.applicant_id !== view.pending.id) {
      return errorJson("طلب التوظيف ده اتحسم خلاص يا زعيم، حدّث الشاشة وشوف المتقدم الحالي", 400);
    }
    const cand = view.pending;
    if (d.decision === "accept") {
      if (money < cand.cost) {
        return errorJson("الفلوس مش كفاية لتعيين " + cand.name + ": مرتب التعيين " + cand.cost.toLocaleString("en-US") +
          " ومعاك " + money.toLocaleString("en-US") + " — ما اتخصمش أي حاجة والمتقدم لسه مستني قرارك", 400, { need: cand.cost, have: money, code: "insufficient_money" });
      }
      money -= cand.cost;
      prestige += cand.prestige; power += 1;
      const loyaltyGain = cand.loyalty >= 80 ? 3 : 2;
      s.loyalty = Math.min(100, s.loyalty + loyaltyGain);
      s.troops[role.label] = (s.troops[role.label] || 0) + 1;
      s.xp += 15;
      s.gang_members = s.gang_members || [];
      if (!s.gang_members.some((m) => m.id === cand.id)) {
        s.gang_members.push({ id: cand.id, name: cand.name, type: "member", role: role.title,
          troop_label: role.label, building: role.building, nationality: cand.nationality,
          level: 1, skill: cand.skill, skill_rank: 0, skill_name: null,
          loyalty: cand.loyalty, face: cand.face, joined_at: now, prestige_contribution: cand.prestige });
      }
      msg = "✅ قبلت " + cand.name + " (" + cand.nationality + ") في وظيفة " + role.title +
        " بمرتب تعيين " + cand.cost.toLocaleString("en-US") + " 💵 — بقى عندك " + s.troops[role.label] +
        " من " + role.label + " وانضم تلقائيًا لقائمة العصابة، الهيبة +" + cand.prestige + " وولاء العيلة +" + loyaltyGain;
    } else {
      prestige = prestige - 1; power -= 1;
      s.loyalty = Math.max(0, s.loyalty - 2);
      msg = "❌ رفضت طلب " + cand.name + " لوظيفة " + role.title +
        " — الخبر انتشر في الشارع، الهيبة -1 وولاء العيلة -2، ومتقدم جديد هييجي بعد فترة";
    }
    const rec = s.applicants[role.id] || {};
    s.applicants[role.id] = { seq: (rec.seq || 0) + 1, next_at: now + APPLICANT_COOLDOWN_SECONDS };
  } else if (path === "/api/collect") {
    msg = gain
      ? "الدخل انضاف تلقائيًا +" + gain.toLocaleString("en-US") + " 💵 بقى معاك " + money.toLocaleString("en-US")
      : "الدخل بيزيد تلقائيًا " + ratePerHour.toLocaleString("en-US") + " في الساعة في عداد الدخل فوق الشاشة الرئيسية";
  } else {
    return errorJson("المسار غير موجود", 404);
  }

  if (gain && path !== "/api/collect") msg += " (ودخل متراكم +" + gain.toLocaleString("en-US") + " 💵)";
  // نظام الهيبة: سقف 100 وحد أدنى 10 عشان يفضل زعيم، حدث واحد
  // +5/-5 بالكتير، وتنزل ببطء ونسبيًا وتفضل مترنحة: القرار الخطأ
  // بس هو اللي ينزلها 1/2/3 والكبيرة 5، ولا نزول تلقائي مع الوقت.
  // قرب القمة الزيادة أصعب، وقرب الحد الأدنى النزول أهدى.
  let pDelta = Math.max(-5, Math.min(5, prestige - prestigeStart));
  if (pDelta > 0) {
    if (prestigeStart >= 90) pDelta = 1;
    else if (prestigeStart >= 75) pDelta = Math.max(1, Math.ceil(pDelta * 0.6));
  } else if (pDelta < 0) {
    if (prestigeStart <= 15) pDelta = Math.max(pDelta, -2);
    else if (prestigeStart <= 20) pDelta = Math.max(pDelta, -3);
  }
  prestige = clampPrestige(prestigeStart + pDelta);
  let powerDelta = Math.max(-5, Math.min(5, power - powerStart));
  if (powerDelta > 0 && powerStart >= 90) powerDelta = Math.min(powerDelta, 1);
  else if (powerDelta < 0 && powerStart <= 15) powerDelta = Math.max(powerDelta, -2);
  else if (powerDelta < 0 && powerStart <= 20) powerDelta = Math.max(powerDelta, -3);
  power = clampPower(powerStart + powerDelta);
  s.power = power;
  if (dialogue && dialogue.effects) {
    // prestige هو الفرق الفعلي المحفوظ، وprestige_earned هو المستحق
    // بعد تخفيف قرب القمة/الحد الأدنى وقبل السقف. عند 100 قد يكون
    // الفعلي 0 رغم استحقاق +1؛ الواجهة تعرض المستحق وتوضح السقف
    // بدل إظهار 0 كأن القرار لم يرفع الهيبة.
    dialogue.effects.prestige = prestige - prestigeStart;
    dialogue.effects.prestige_earned = pDelta;
    dialogue.effects.prestige_before = prestigeStart;
    dialogue.effects.prestige_after = prestige;
    dialogue.effects.prestige_capped = pDelta > 0 && prestige < prestigeStart + pDelta;
    dialogue.effects.prestige_floored = pDelta < 0 && prestige > prestigeStart + pDelta;
    dialogue.effects.power = power - powerStart;
  }
  heat = Math.max(0, Math.min(100, heat));
  const oldLevel = Math.max(level || 1, levelFromXp(xpStart));
  level = Math.max(oldLevel, levelFromXp(s.xp));
  if (level > oldLevel) msg += " ⭐ مبروك يا زعيم! وصلت مستوى " + level + " من " + MAX_LEVEL;
  let gemsEarned = 0;
  if (dialogue && dialogue.effects && prestige > prestigeStart) {
    gemsEarned += (prestige - prestigeStart) >= 3 ? 3 : (prestige - prestigeStart);
    if (path === "/api/challenge") gemsEarned += 2;
  }
  if (level > oldLevel) gemsEarned += 10 * (level - oldLevel);
  if (gemsEarned > 0) {
    s.gems = (s.gems || 0) + gemsEarned;
    if (dialogue && dialogue.effects) dialogue.effects.gems = gemsEarned;
    msg += " 💎 وكسبت " + gemsEarned + " جوهرة نادرة (رصيدك " + s.gems + ")";
  } else if (dialogue && dialogue.effects) dialogue.effects.gems = 0;
  chapterView(s, { level, prestige, power, loyalty:s.loyalty, heat, money });
  Object.assign(player, { money, prestige, heat, level, state: s });
  const saved = await savePlayer(db, token, player, player.version);
  if (!saved.ok) return saveFailureResponse(saved);
  return json({ message: msg, dialogue, player: pub(player) });
}

async function handleImage(kv, path) {
  // /img/<building-id>.webp أو /img/cover.jpg — قائمة بيضاء فقط،
  // عشان محدش يقرأ مفاتيح KV تانية من المسار ده.
  let key = null;
  let type = null;
  if (path === "/img/cover.jpg") {
    key = "img:cover";
    type = "image/jpeg";
  } else if (path === "/img/map-v333.webp" || path === "/img/map-v333-lo.webp" || /^\/img\/map-v333-t[0-7]\.webp$/.test(path) || path === "/img/map-v329.webp" || path === "/img/map-v329-lo.webp" || /^\/img\/map-v329-t[0-7]\.webp$/.test(path) || path === "/img/map-v328.webp" || path === "/img/map-v328-lo.webp" || /^\/img\/map-v328-t[0-7]\.webp$/.test(path) || path === "/img/map-v327.webp" || path === "/img/map-v327-lo.webp" || /^\/img\/map-v327-t[0-7]\.webp$/.test(path) || path === "/img/map.webp" || path === "/img/map-lo.webp" || path === "/img/map-wide-lo.webp" || path === "/img/map-wide.webp" || path === "/img/map-hi.webp" || /^\/img\/map-t[0-7]\.webp$/.test(path) || path === "/img/icon.webp" || path === "/img/guard-car.webp" || path === "/img/bike-rider.webp" || path === "/img/faces1.webp" || path === "/img/faces2.webp" || path === "/img/icon-boss.webp" || path === "/img/map-v2.webp" || path === "/img/roco.webp" || path === "/img/victor.webp" || path === "/img/diego.webp" || path === "/img/volkov.webp" || path === "/img/wise.webp" || /^\/img\/char-[a-z]+-v330\.webp$/.test(path) || /^\/img\/hero-(don|roco|victor|sofia|cairo|anastasia|zero|vivian|clara|fini|bruno|chef|valeria|marco|diego|volkov|lawyer|wise|giuseppe|silvano|renata|gabriel|armsdealer)-v342\.webp$/.test(path) || /^\/img\/unit-(biker-(riders|attackers|asphalt-falcons|road-wolves|night-knights|engine-ghosts|legend|asphalt-kings)|mercenary-(mercenaries|snipers|shadow-soldiers|breach-pros|elite-snipers|storm-squad|throne-forces|black-guard))\.webp$/.test(path) ||
             ITEMS.some((it) => path === "/img/item-" + it.id + ".webp" || /^\/img\/item-[a-z]+-l(?:[1-9]|10)\.webp$/.test(path) && ITEMS.some((x) => path.startsWith("/img/item-" + x.id + "-l") && Number(path.match(/-l(\d+)\.webp$/)[1]) <= x.max_level))) {
    key = "img:" + path.slice(5, -5).replace(/-v342$/, "-v341");
    type = "image/webp";
  } else {
    const m = /^\/img\/([a-z]+)\.webp$/.exec(path);
    if (m && BUILDINGS.some((b) => b.id === m[1])) {
      key = "img:" + m[1];
      type = "image/webp";
    }
  }
  if (!key) return errorJson("الصورة غير موجودة", 404);
  // صور القوات مضمّنة في الكود حتى يعمل فرع نظيف وينشر دون رفع KV مسبق.
  const collectible = /^\/img\/(item-(?:lion-l2|yacht-l3)\.webp)$/.exec(path);
  if (collectible) {
    const bytes = embeddedCollectibleImage(collectible[1]);
    if (bytes) return new Response(bytes, {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "ETag": '"' + collectible[1] + "-" + bytes.byteLength + '"',
      },
    });
  }
  const embedded = /^\/img\/(unit-(?:biker-(?:riders|attackers|asphalt-falcons|road-wolves|night-knights|engine-ghosts|legend|asphalt-kings)|mercenary-(?:mercenaries|snipers|shadow-soldiers|breach-pros|elite-snipers|storm-squad|throne-forces|black-guard))\.webp)$/.exec(path);
  const legacy = /^\/img\/(faces1|faces2|icon-boss|map-v2|roco|victor)\.webp$/.exec(path);
  if (embedded || legacy) {
    const bytes = embedded ? embeddedUnitImage(embedded[1]) : embeddedLegacyAsset(legacy[1] + ".webp");
    if (bytes) return new Response(bytes, {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "ETag": '"' + (embedded ? embedded[1] : legacy[1]) + "-" + bytes.byteLength + '"',
      },
    });
  }
  if (!kv) return storageMissing();
  let buf = await kv.get(key, { type: "arrayBuffer" });
  if (!buf) {
    // أصول كبيرة مرفوعة على أجزاء img:<name>:0..N وتتجمع هنا.
    const parts = [];
    for (let i = 0; i < 40; i++) {
      const part = await kv.get(key + ":" + i, { type: "arrayBuffer" });
      if (!part) break;
      parts.push(new Uint8Array(part));
    }
    if (parts.length) {
      const total = parts.reduce((n, x) => n + x.length, 0);
      const joined = new Uint8Array(total);
      let off = 0;
      for (const part of parts) { joined.set(part, off); off += part.length; }
      buf = joined.buffer;
    }
  }
  if (!buf) return errorJson("الصورة لسه ما اترفعتش على التخزين", 404);
  return new Response(buf, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(buf.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

async function handleAudio(kv, key = "audio:horror-gunfire") {
  if (!kv) return storageMissing();
  let buf = await kv.get(key, { type: "arrayBuffer" });
  if (!buf) {
    const parts = [];
    for (let i = 0; i < 40; i++) {
      const part = await kv.get(key + ":" + i, { type: "arrayBuffer" });
      if (!part) break;
      parts.push(new Uint8Array(part));
    }
    if (parts.length) {
      const joined = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
      let off = 0;
      for (const part of parts) { joined.set(part, off); off += part.length; }
      buf = joined.buffer;
    }
  }
  if (!buf) return errorJson("الموسيقى لسه ما اترفعتش على التخزين", 404);
  return new Response(buf, {
    headers: { "Content-Type": "audio/mpeg", "Content-Length": String(buf.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable" },
  });
}

async function handleIntroVideo(kv, request) {
  if (!kv) return storageMissing();
  let buf = await kv.get("video:intro-calm", { type: "arrayBuffer" });
  if (!buf) {
    const parts = [];
    for (let i = 0; i < 40; i++) {
      const part = await kv.get("video:intro-calm:" + i, { type: "arrayBuffer" });
      if (!part) break;
      parts.push(new Uint8Array(part));
    }
    if (parts.length) {
      const joined = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
      let off = 0;
      for (const part of parts) { joined.set(part, off); off += part.length; }
      buf = joined.buffer;
    }
  }
  if (!buf) return errorJson("فيديو الافتتاح لسه ما اترفعش على التخزين", 404);
  const total = buf.byteLength;
  const range = request.headers.get("Range");
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (m && (m[1] !== "" || m[2] !== "")) {
    let start = m[1] === "" ? Math.max(0, total - Number(m[2])) : Number(m[1]);
    let end = m[1] === "" || m[2] === "" ? total - 1 : Math.min(total - 1, Number(m[2]));
    if (start > end || start >= total) {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
    }
    const slice = buf.slice(start, end + 1);
    return new Response(slice, {
      status: 206,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(slice.byteLength),
        "Content-Range": "bytes " + start + "-" + end + "/" + total,
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }
  return new Response(buf, {
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}


const HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<title>DONDARO — Rise of the Don</title>
<link rel="icon" href="/img/icon.webp?v=28">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#07050a;font-family:system-ui,"Segoe UI",Tahoma,Arial,sans-serif;color:#fff}
#stage{position:fixed;inset:0;height:100dvh;overflow:hidden}
#mapWrap{position:absolute;inset:0;overflow:hidden;touch-action:none;cursor:grab}
#mapWrap:active{cursor:grabbing}
#mapWorld{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
#mapCity{position:absolute;inset:0}
#mapBackdrop{display:none}
#zoomBtns{position:absolute;bottom:118px;left:8px;z-index:20;display:grid;gap:6px}
#mapImg{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;user-select:none;-webkit-user-drag:none;pointer-events:none}
#mapTiles{position:absolute;inset:0;opacity:0;transition:opacity .35s;pointer-events:none}
#mapTiles.on{opacity:1}
#mapTiles img{position:absolute;width:calc(50% + 1px);height:calc(25% + 1px);filter:contrast(1.04) saturate(1.05);object-fit:fill;user-select:none;-webkit-user-drag:none}
#ambience{position:absolute;inset:0;pointer-events:none;z-index:3;transition:background 1.2s}
body[data-ambience="day"] #mapImg{filter:brightness(1.05) saturate(1.12) sepia(.18)}
body[data-ambience="day"] #ambience{background:linear-gradient(180deg,rgba(120,180,255,.10),transparent 45%)}
#mapImg{transition:filter 1.2s}
.police-img{position:absolute;object-fit:cover;border-radius:10px;pointer-events:none;z-index:4;box-shadow:0 6px 18px rgba(0,0,0,.65)}
#vignette{position:absolute;inset:0;pointer-events:none;z-index:8;background:radial-gradient(90% 90% at 50% 45%,transparent 55%,rgba(0,0,0,.55));box-shadow:inset 0 0 90px rgba(0,0,0,.7)}
.hotspot{position:absolute;background:transparent;border:0;cursor:pointer;padding:0;z-index:5}
.hotspot:focus-visible{outline:2px solid #ffe9a8;outline-offset:-2px}
.b-label{position:absolute;transform:translate(-50%,-100%) scale(var(--inv,1));transform-origin:50% 100%;z-index:6;pointer-events:none;text-align:center;
font-weight:800;font-size:clamp(11px,3.2vw,17px);line-height:1.25;color:#fff;white-space:nowrap;
text-shadow:0 2px 4px #000,0 0 10px rgba(0,0,0,.95),0 0 3px #000}
.b-label small{display:block;color:#ffd968;font-size:.82em;text-shadow:0 2px 4px #000,0 0 8px #000}
/* أشخاص قليلون بأسمائهم الفعلية: حارسا بوابة يمشيان خطوات طولية ويرجعان،
   والباقي واقفون ثابتون قدام مبانيهم. حركة transform فقط، بلا طلبات سيرفر. */
.walker{position:absolute;z-index:7;pointer-events:none;width:16px;height:30px;margin:-15px 0 0 -8px;transform:translate(-50%,0)}
.walker .head{width:8px;height:8px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f2c79b,#c98d5f);margin:0 auto;position:relative;z-index:2}
.walker .body{width:11px;height:13px;border-radius:5px 5px 3px 3px;margin:1px auto 0;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35),inset -3px 0 4px rgba(0,0,0,.45);position:relative;z-index:2}
.walker .legs{display:flex;justify-content:center;gap:3px;position:relative;z-index:1}
.walker .legs i{width:3.5px;height:8px;background:#14161c;display:block;transform-origin:top;border-radius:2px}
.walker.pacing{animation:pace 4.4s ease-in-out infinite}
.walker.pacing .legs i{animation:step .42s ease-in-out infinite alternate}
.walker.pacing .legs i:last-child{animation-delay:-.21s}
@keyframes pace{0%,18%{transform:translate(-50%,0)}45%,62%{transform:translate(-50%,15px)}88%,100%{transform:translate(-50%,0)}}
@keyframes step{from{transform:rotate(22deg)}to{transform:rotate(-22deg)}}
.walker .wname{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);font-size:10.5px;font-weight:800;white-space:nowrap;color:#ffe9a8;text-shadow:0 1px 3px #000,0 0 6px #000,0 0 2px #000;padding-bottom:2px}
body.paused .walker.pacing,body.paused .walker.pacing .legs i{animation-play-state:paused}
/* شريط علوي */
#topbar{position:absolute;top:0;right:0;left:0;z-index:20;display:flex;align-items:center;gap:6px;
padding:6px 8px;flex-wrap:wrap;background:linear-gradient(180deg,rgba(5,3,8,.88),rgba(5,3,8,0));pointer-events:none}
#topbar>*{pointer-events:auto}
#logoBox{display:flex;align-items:center;gap:7px;background:rgba(10,6,10,.72);border:1px solid rgba(245,197,66,.65);
border-radius:12px;padding:3px 10px 3px 4px}
#logoBox img{width:38px;height:38px;border-radius:9px;object-fit:cover;border:1px solid #f5c542}
#logoBox b{letter-spacing:2px;font-size:17px;background:linear-gradient(180deg,#ffe9a8,#f5c542 60%,#b8860b);
-webkit-background-clip:text;background-clip:text;color:transparent}
#logoBox small{display:block;letter-spacing:0;color:#f3d98b;font-size:10px}
.res{display:flex;align-items:center;gap:5px;background:rgba(10,10,18,.78);border:1px solid rgba(245,197,66,.5);
border-radius:999px;padding:5px 11px;font-weight:800;font-size:clamp(11px,1.5vw,15px);white-space:nowrap}
.res span{color:#ffd968}
#topSpacer{flex:1}
.round-btn{width:38px;height:38px;flex:none;border-radius:50%;border:1px solid rgba(245,197,66,.7);cursor:pointer;
background:radial-gradient(circle at 35% 30%,#3a2c14,#14100a 75%);color:#ffe9a8;font-size:18px;
display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,.6)}
.round-btn:active{transform:scale(.93)}
/* أزرار جانبية */
#sideBtns{position:absolute;top:112px;inset-inline-start:6px;z-index:20;display:grid;gap:5px}
.side-btn{width:47px;min-height:43px;padding:4px 2px;border-radius:12px;border:1px solid rgba(245,197,66,.65);cursor:pointer;
background:linear-gradient(180deg,rgba(32,22,12,.92),rgba(12,8,10,.92));color:#ffe9a8;font-weight:800;font-size:11px;
display:grid;justify-items:center;gap:2px;box-shadow:0 5px 14px rgba(0,0,0,.6)}
.side-btn i{font-style:normal;font-size:16px;line-height:1}
.side-btn:active{transform:scale(.94)}
#bottomBtns{position:absolute;bottom:6px;inset-inline-start:6px;z-index:20;display:flex;gap:5px}
#collectBtn{position:absolute;bottom:6px;inset-inline-end:6px;z-index:20}
.gold-btn{border:0;border-radius:10px;cursor:pointer;min-height:36px;padding:6px 10px;font-weight:800;font-size:13px;color:#171106;
background:linear-gradient(180deg,#ffd968,#f5c542 60%,#d9a521);box-shadow:0 5px 16px rgba(245,197,66,.4)}
.gold-btn:active{transform:scale(.96)}
.gold-btn:disabled{filter:grayscale(.7);opacity:.6}
.ghost-btn{border:1px solid #f5c542;border-radius:10px;cursor:pointer;min-height:36px;padding:6px 10px;font-weight:800;font-size:13px;
background:linear-gradient(180deg,#2a1c10,#160f0c);color:#ffe9a8}
/* v3.10: الرسالة الخضراء فوق الشاشة صغيرة، 5 ثوانٍ بطلب محمد، ولا تغطي أزرار القرار */
#msg{position:absolute;top:calc(env(safe-area-inset-top) + 112px);right:50%;transform:translateX(50%) translateY(-8px);z-index:95;background:rgba(20,8,12,.94);border:1px solid rgba(245,197,66,.75);border-radius:12px;padding:7px 11px;box-shadow:0 10px 28px rgba(0,0,0,.7);width:max-content;max-width:min(92vw,430px);text-align:center;
font-weight:800;font-size:13.5px;line-height:1.55;color:#9fe8a9;text-shadow:0 2px 6px #000,0 0 12px rgba(0,0,0,.9);pointer-events:none;opacity:0;visibility:hidden;transition:opacity .25s ease,transform .25s ease,visibility .25s}
#msg.show{opacity:1;visibility:visible;transform:translateX(50%)}
#msg.err{color:#ff9a9a}
body.panel-open #incomePill{display:none}
.res.flash{border-color:#9fe8a9;box-shadow:0 0 14px rgba(120,255,150,.75)}
#rotateHint{position:absolute;top:56px;right:50%;transform:translateX(50%);z-index:40;display:none;
background:rgba(120,10,20,.92);border:1px solid #ffd968;color:#fff;font-weight:800;border-radius:999px;padding:7px 16px;font-size:14px}
@media (orientation:landscape){#rotateHint{display:block}}
/* لوحات */
.overlay{position:absolute;inset:0;z-index:50;display:none;align-items:center;justify-content:center;
background:rgba(3,2,6,.55);padding:10px}
.overlay.open{display:flex}
.panel{width:min(520px,92vw);max-height:90dvh;overflow:auto;border-radius:18px;border:2px solid rgba(245,197,66,.75);
background:linear-gradient(180deg,rgba(26,18,14,.97),rgba(12,9,14,.97));box-shadow:0 18px 50px rgba(0,0,0,.8);padding:12px}
.panel-head{display:flex;align-items:center;gap:10px;margin:-12px -12px 8px;padding:10px 12px 6px;position:relative;top:auto;z-index:3;background:linear-gradient(180deg,rgba(26,18,14,.99),rgba(26,18,14,.94))}
.panel-head h3{margin:0;color:#ffd968;font-size:18px;flex:1}
.close-x{width:40px;height:40px;border-radius:50%;border:1px solid #f5c542;background:#2a0d12;color:#ffe9a8;
font-size:17px;font-weight:800;cursor:pointer;flex:none}

/* حوارات الرسائل: خلفية سينمائية حسب المكان، رسالة ثم أزرار قرار صغيرة
   أحمر غامق/ذهبي تحتها، والضغط يكتب رسالة الزعيم ويبعتها تلقائيًا. */
.panel[data-scene]{background-size:cover;background-position:center}
.panel[data-scene="police"]{background-image:linear-gradient(180deg,rgba(4,8,24,.88),rgba(10,6,16,.96)),url(/img/police.webp?v=29)}
.panel[data-scene="court"]{background-image:linear-gradient(180deg,rgba(24,16,6,.88),rgba(12,8,14,.96)),url(/img/court.webp?v=29)}
.panel[data-scene="market"]{background-image:linear-gradient(180deg,rgba(36,18,4,.86),rgba(14,8,12,.96)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="office"]{background-image:linear-gradient(180deg,rgba(28,6,10,.88),rgba(10,7,14,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="hospital"]{background-image:linear-gradient(180deg,rgba(4,24,24,.88),rgba(10,10,16,.96)),url(/img/hospital.webp?v=29)}
.chat-log{display:grid;gap:8px;margin-top:8px}
.chat-msg{max-width:88%;padding:9px 11px;border-radius:14px;line-height:1.55;font-size:14px;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.chat-msg.in{justify-self:start;background:rgba(20,16,24,.94);border:1px solid rgba(245,197,66,.55);border-bottom-right-radius:4px}
.chat-msg.out{justify-self:end;background:linear-gradient(180deg,#7a1220,#4d0a14);border:1px solid #f5c542;color:#fff3d6;border-bottom-left-radius:4px}
.chat-msg b{color:#ffd968}
.chat-msg .typing::after{content:"▌";color:#ffd968;animation:blink 0.7s infinite}
@keyframes blink{50%{opacity:0}}
.decision-btn{min-height:40px;padding:7px 10px;border-radius:11px;border:1px solid #f5c542;
background:linear-gradient(180deg,#7a1220,#4d0a14);color:#ffe9a8;font-weight:800;font-size:13px;cursor:pointer}
.decision-btn:disabled{opacity:.45;cursor:default}
.char-row{display:flex;gap:12px;align-items:stretch}
.char-face{width:100%;aspect-ratio:3/4;border-radius:14px;border:2px solid rgba(245,197,66,.7);flex:none;
background-size:500% auto;background-repeat:no-repeat;box-shadow:0 8px 22px rgba(0,0,0,.6)}
.char-say{flex:1;display:flex;flex-direction:column;gap:7px}
.char-name{font-weight:800;color:#ffe9a8;font-size:17px}
.speech{background:rgba(255,244,214,.1);border:1px solid rgba(245,197,66,.4);border-radius:11px;
padding:8px 10px;line-height:1.65;font-size:14.5px}
.info-line{color:#dbe7ff;font-size:14px;line-height:1.7}
.unit-row{display:grid;grid-template-columns:1fr auto auto;gap:9px;align-items:center;padding:6px 2px;border-bottom:1px solid rgba(245,197,66,.22)}
.unit-row small{display:block;color:#bcd2ff}
.unit-row input{width:78px;min-height:44px;margin:0;padding:8px;text-align:center;font-size:17px;font-weight:800}
.applicant-card{border:1px solid rgba(245,197,66,.65);border-radius:14px;background:rgba(24,16,10,.94);padding:9px;margin:8px 0}
.applicant-card .char-face{width:74px;min-height:88px}
.applicant-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:8px}
.applicant-actions button{min-height:44px}
.train-total{font-weight:800;color:#ffd968;padding:7px 2px 0;font-size:14.5px}
.chars-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:7px;margin:8px 0}
.char-card{border:1px solid rgba(245,197,66,.55);border-radius:11px;overflow:hidden;background:rgba(20,14,10,.9);cursor:pointer;padding:0;color:#fff;font-weight:800;font-size:11.5px}
.char-card .cf{aspect-ratio:4/3;background-size:500% auto;background-repeat:no-repeat}
.char-card span{display:block;padding:4px 2px;color:#ffe9a8}
.items-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:8px}
.panel-actions:empty{display:none}
.item-card{border:1px solid rgba(245,197,66,.55);border-radius:14px;overflow:hidden;background:rgba(20,14,10,.9)}
.item-card img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}
.item-card .it-body{padding:7px 9px 9px}
.item-card b{color:#ffe9a8;font-size:14.5px}
.item-card small{display:block;color:#bcd2ff;line-height:1.55;margin:2px 0 5px}
.item-card .gold-btn,.item-card .ghost-btn{width:100%;padding:8px 6px;font-size:13.5px}
.panel-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:10px;position:static;bottom:auto;z-index:3;background:linear-gradient(180deg,rgba(12,9,14,.92),rgba(12,9,14,.99));padding:8px 0 10px}
.panel-actions .wide{grid-column:1/-1}
#listActions .gold-btn{background:linear-gradient(180deg,#8f1220,#5c0a14 60%,#3d060d);color:#ffe9a8;border:1px solid #f5c542;box-shadow:0 4px 14px rgba(160,20,35,.45),inset 0 1px 0 rgba(255,217,104,.5)}
#listActions .ghost-btn{background:linear-gradient(180deg,#2a0d12,#14060a);color:#ffe9a8;border:1px solid rgba(245,197,66,.8)}
.list-row{display:grid;grid-template-columns:auto 1fr auto;gap:9px;align-items:center;padding:6px 2px;border-bottom:1px solid rgba(245,197,66,.22)}
.list-row:last-child{border-bottom:0}
.list-row small{display:block;color:#bcd2ff}
.rank{width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;
background:linear-gradient(180deg,#ffd968,#d9a521);color:#171106}
input,select{width:100%;padding:12px;border-radius:12px;border:1px solid #8a6a1c;background:#171008;color:#fff;font-size:16px;margin:6px 0 10px}
#loginPanel{text-align:center}
#loginPanel{width:min(400px,94vw)}
#loginPanel img{width:118px;height:118px;border-radius:22px;border:2px solid #f5c542;object-fit:cover;box-shadow:0 12px 34px rgba(0,0,0,.7)}
#loginPanel h2{margin:8px 0 2px;letter-spacing:3px;font-size:30px;background:linear-gradient(180deg,#ffe9a8,#f5c542 60%,#b8860b);
-webkit-background-clip:text;background-clip:text;color:transparent}
.hidden{display:none!important}
@media (max-height:500px){.char-face{width:78px;min-height:94px}.unit-row{padding:3px 2px}.unit-row input{min-height:40px}.train-total{padding-top:4px;font-size:13.5px}#sideBtns{top:56px;gap:5px}.side-btn{width:48px;min-height:42px;padding:3px 2px;font-size:10.5px}.side-btn i{font-size:16px}#bottomBtns{bottom:6px}.gold-btn,.ghost-btn{min-height:42px;padding:8px 13px;font-size:14px}.speech{font-size:14px;line-height:1.6;padding:8px 10px}.panel-head h3{font-size:17px}}
@media (max-width:980px){#logoBox small{display:none}#logoBox b{font-size:14px}#logoBox img{width:32px;height:32px}.res{padding:4px 8px;font-size:12px}#topbar{gap:4px;padding:5px 6px}}

.panel[data-scene="bikers"]{background-image:linear-gradient(180deg,rgba(20,8,4,.9),rgba(12,6,10,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="mercenary"]{background-image:linear-gradient(180deg,rgba(10,14,8,.92),rgba(8,8,10,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="garage"]{background-image:linear-gradient(180deg,rgba(8,10,18,.92),rgba(8,8,12,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="range"]{background-image:linear-gradient(180deg,rgba(14,8,20,.92),rgba(8,6,12,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="screens"]{background-image:linear-gradient(180deg,rgba(2,16,20,.94),rgba(4,8,14,.98)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="casino"]{background-image:linear-gradient(180deg,rgba(28,4,18,.9),rgba(12,4,12,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="kitchen"]{background-image:linear-gradient(180deg,rgba(30,14,2,.9),rgba(14,8,6,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="bank"]{background-image:linear-gradient(180deg,rgba(16,14,4,.92),rgba(10,8,8,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="port"]{background-image:linear-gradient(180deg,rgba(2,14,26,.9),rgba(4,8,16,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="rival"]{background-image:linear-gradient(180deg,rgba(18,2,8,.92),rgba(10,4,8,.98)),url(/img/map-v333-lo.webp?v=46)}
.dlg-scene-emoji{position:absolute;inset-inline-end:8px;bottom:2px;font-size:64px;opacity:.35;filter:drop-shadow(0 4px 10px rgba(0,0,0,.7))}
@media (prefers-reduced-motion:reduce){.walker.pacing,.walker.pacing .legs i,.bubble{animation:none}}
.bubble{position:absolute;z-index:15;transform:translate(-50%,-130%) scale(var(--inv,1));transform-origin:50% 100%;max-width:150px;min-height:44px;cursor:pointer;
background:rgba(255,248,230,.96);color:#1c1408;border:2px solid #b8860b;border-radius:14px;padding:7px 11px;
font-weight:800;font-size:12px;line-height:1.45;text-align:center;box-shadow:0 8px 20px rgba(0,0,0,.55)}
.bubble::after{content:"";position:absolute;top:100%;right:50%;transform:translateX(50%);border:7px solid transparent;border-top-color:#b8860b}

/* شاشة الحوار الموحدة المعتمدة من محمد: تصميم ثابت لكل الشخصيات */
.panel[data-scene]{animation:scenePan 24s ease-in-out infinite alternate}
@keyframes scenePan{from{background-position:50% 40%}to{background-position:50% 60%}}
.bubble{animation:bubblePulse 1.6s ease-in-out infinite}
@keyframes bubblePulse{0%,100%{box-shadow:0 8px 20px rgba(0,0,0,.55)}50%{box-shadow:0 8px 26px rgba(245,197,66,.75)}}
.chat-msg{animation:msgIn .45s ease both}
@keyframes msgIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.decision-btn{animation:btnSlide .5s ease both}
@keyframes btnSlide{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
.dlg-prestige{display:flex;align-items:center;gap:8px;margin:2px 0 8px}
.dlg-prestige .crown{font-size:26px;filter:drop-shadow(0 2px 6px rgba(245,197,66,.8))}
.dlg-bar{flex:1;height:14px;border:1px solid #b8860b;border-radius:999px;background:rgba(0,0,0,.65);overflow:hidden}
.dlg-bar i{display:block;height:100%;background:linear-gradient(90deg,#7a1220,#c81e2e,#f5c542);border-radius:999px;transition:width .8s ease}
.dlg-hero{position:relative;border-radius:16px;overflow:hidden;border:1px solid rgba(245,197,66,.65);min-height:210px;background-size:contain;background-repeat:no-repeat;background-position:center top;background-color:#0d0d0f}
.dlg-hero .plate{position:absolute;top:10px;inset-inline-start:10px;background:linear-gradient(180deg,rgba(122,18,32,.94),rgba(60,8,16,.94));border:1px solid #f5c542;border-radius:12px;padding:7px 14px}
.dlg-hero .plate b{font-size:19px;color:#fff3d6;display:block}
.dlg-hero .plate small{color:#ffd968;font-weight:700}
.dlg-loyal{display:flex;gap:14px;margin:8px 2px 2px;font-weight:800;color:#ffe9a8;font-size:13.5px}
.dlg-msg{display:flex;gap:9px;align-items:flex-start;margin-top:10px}
.dlg-avatar{width:52px;height:52px;border-radius:50%;flex:none;border:2px solid #f5c542;background-size:contain;background-repeat:no-repeat;background-position:center top;background-color:#0d0d0f;box-shadow:0 6px 16px rgba(0,0,0,.6)}
.dlg-bubble{flex:1;background:rgba(8,6,12,.94);border:1px solid rgba(245,197,66,.7);border-radius:16px;border-top-right-radius:4px;padding:10px 13px;line-height:1.65;font-size:15px}
.dlg-bubble small{color:#ffd968;font-weight:800;display:block;margin-bottom:3px}
.typing-dots{display:inline-flex;gap:7px;align-items:center;background:rgba(8,6,12,.9);border:1px solid rgba(245,197,66,.55);border-radius:999px;padding:7px 14px;margin-top:9px;font-weight:800;color:#ffe9a8}
.typing-dots i{width:7px;height:7px;border-radius:50%;background:#ffd968;animation:dotBounce 1s infinite}
.typing-dots i:nth-child(2){animation-delay:.15s}.typing-dots i:nth-child(3){animation-delay:.3s}
@keyframes dotBounce{0%,100%{transform:translateY(0);opacity:.5}50%{transform:translateY(-5px);opacity:1}}
.dlg-choose{text-align:center;color:#ffd968;font-weight:800;margin:14px 0 4px;letter-spacing:1px}
.dlg-choose::before,.dlg-choose::after{content:" ◆ ";color:#b8860b}
.decision-btn.wide-choice{grid-column:1/-1;display:flex;align-items:center;gap:11px;text-align:start;min-height:54px;padding:9px 13px;border-radius:14px;font-size:15px;background:linear-gradient(180deg,#8f1220,#5c0a14 60%,#3d060d);box-shadow:0 6px 18px rgba(160,20,35,.45),inset 0 1px 0 rgba(255,217,104,.5)}
.decision-btn.wide-choice .ic{width:38px;height:38px;flex:none;border-radius:50%;border:1px solid #f5c542;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:18px}
.decision-btn.wide-choice small{display:block;color:#f3d98b;font-weight:700;font-size:12px}
.decision-btn.wide-choice .arr{margin-inline-start:auto;color:#ffd968}
.dlg-foot{display:flex;justify-content:space-between;align-items:center;margin-top:12px;color:#f3d98b;font-weight:800;font-size:13px}
.crown-result{text-align:center;font-size:17px;font-weight:900;color:#ffd968;margin-top:10px;background:linear-gradient(180deg,rgba(122,18,32,.96),rgba(48,8,16,.98));border:2px solid #f5c542;border-radius:16px;padding:13px 12px;line-height:1.75;box-shadow:0 12px 34px rgba(0,0,0,.65)}
.crown-result small{display:block;color:#fff3d6;font-size:14px}
.crown-result.glow{animation:crownGlow 1.1s ease}
.crown-result.shake{animation:crownShake .55s ease}
@keyframes crownGlow{0%{transform:scale(.8)}50%{transform:scale(1.18);text-shadow:0 0 24px rgba(245,197,66,1)}100%{transform:scale(1)}}
@keyframes crownShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}

.panel[data-scene="bikers"]{background-image:linear-gradient(180deg,rgba(20,8,4,.9),rgba(12,6,10,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="mercenary"]{background-image:linear-gradient(180deg,rgba(10,14,8,.92),rgba(8,8,10,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="garage"]{background-image:linear-gradient(180deg,rgba(8,10,18,.92),rgba(8,8,12,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="range"]{background-image:linear-gradient(180deg,rgba(14,8,20,.92),rgba(8,6,12,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="screens"]{background-image:linear-gradient(180deg,rgba(2,16,20,.94),rgba(4,8,14,.98)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="casino"]{background-image:linear-gradient(180deg,rgba(28,4,18,.9),rgba(12,4,12,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="kitchen"]{background-image:linear-gradient(180deg,rgba(30,14,2,.9),rgba(14,8,6,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="bank"]{background-image:linear-gradient(180deg,rgba(16,14,4,.92),rgba(10,8,8,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="port"]{background-image:linear-gradient(180deg,rgba(2,14,26,.9),rgba(4,8,16,.97)),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="rival"]{background-image:linear-gradient(180deg,rgba(18,2,8,.92),rgba(10,4,8,.98)),url(/img/map-v333-lo.webp?v=46)}
.dlg-scene-emoji{position:absolute;inset-inline-end:8px;bottom:2px;font-size:64px;opacity:.35;filter:drop-shadow(0 4px 10px rgba(0,0,0,.7))}
@media (prefers-reduced-motion:reduce){.panel[data-scene],.bubble,.chat-msg,.decision-btn,.typing-dots i,.crown-result{animation:none}}

/* رسالة نقص الفلوس داخل نفس الشاشة: خط واضح، 3 ثوانٍ وتختفي،
   مع زرين تمام / روح للمتجر. */
#moneyPopup{position:fixed;top:16dvh;left:50%;transform:translateX(-50%) translateY(-12px);z-index:90;
width:min(460px,90vw);background:linear-gradient(180deg,rgba(74,10,20,.98),rgba(28,6,12,.98));
border:2px solid #f5c542;border-radius:18px;box-shadow:0 22px 60px rgba(0,0,0,.85);
padding:16px;text-align:center;opacity:0;pointer-events:none;transition:opacity .25s,transform .25s}
#moneyPopup.show{opacity:1;transform:translateX(-50%);pointer-events:auto}
#moneyPopup b{display:block;font-size:22px;line-height:1.45;color:#fff3d6}
#moneyPopup span{display:block;font-size:16px;line-height:1.6;color:#ffd968;font-weight:800;margin:6px 0 12px}
#moneyPopup .money-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#moneyPopup button{min-height:48px;font-size:16px}
/* شجرة مهارات الشخصية: اختيار مهارة من اثنتين */
.skill-tree{margin-top:12px;border:1px solid rgba(245,197,66,.65);border-radius:16px;padding:11px;background:rgba(16,10,14,.92)}
.skill-tree h4{margin:0 0 4px;color:#ffd968;font-size:17px}
.skill-options{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:9px}
.skill-option{border:1px solid rgba(245,197,66,.55);border-radius:14px;padding:10px;background:rgba(255,244,214,.06)}
.skill-option.selected{border-color:#ffd968;background:linear-gradient(180deg,rgba(122,18,32,.75),rgba(48,8,16,.9));box-shadow:0 0 0 1px #f5c542 inset}
.skill-option.locked{opacity:.55}
.skill-option b{color:#ffe9a8;font-size:15px;line-height:1.5}
.skill-option small{display:block;color:#dbe7ff;line-height:1.6;margin:4px 0 8px}
.skill-option button{width:100%;min-height:44px}
.skill-pips{letter-spacing:3px;color:#ffd968;font-size:16px}
@media (max-width:420px){.skill-options{grid-template-columns:1fr}}

/* الهوية الموحدة المعتمدة: أحمر مع أصفر/ذهبي في كل الشاشات والأيقونات */
:root{--don-red:#8f1220;--don-red-dark:#3d060d;--don-gold:#f5c542;--don-yellow:#ffd968;--don-ink:#fff3d6}
#vignette{background:radial-gradient(90% 90% at 50% 45%,transparent 52%,rgba(61,6,13,.62));box-shadow:inset 0 0 90px rgba(61,6,13,.85)}
.b-label{background:linear-gradient(180deg,rgba(143,18,32,.92),rgba(61,6,13,.94));border:1px solid var(--don-gold);border-radius:999px;padding:2px 9px;color:var(--don-ink)}
.b-label small{color:var(--don-yellow)}
#logoBox,.res{background:linear-gradient(180deg,rgba(61,6,13,.92),rgba(18,4,8,.92));border-color:var(--don-gold);color:var(--don-ink)}
.res span{color:var(--don-yellow)}
.round-btn{background:radial-gradient(circle at 35% 30%,var(--don-yellow),var(--don-red) 72%);border-color:var(--don-gold);color:#2a060b}
.side-btn{background:linear-gradient(180deg,var(--don-red),var(--don-red-dark));border-color:var(--don-gold);color:var(--don-ink)}
.side-btn i{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#fff3d6,var(--don-yellow) 55%,#d9a521);border:1px solid var(--don-red-dark);box-shadow:0 3px 10px rgba(0,0,0,.55)}
.side-btn.gang-btn{width:60px;height:60px;border-radius:50%;border:3px solid var(--don-gold);background:radial-gradient(circle at 35% 28%,var(--don-yellow),#d9a521 58%,var(--don-red));color:#2a060b;box-shadow:0 8px 24px rgba(245,197,66,.55),0 0 0 3px rgba(143,18,32,.75)}
.side-btn.gang-btn i{background:transparent;border:0;box-shadow:none;font-size:22px}
.gold-btn{background:linear-gradient(180deg,var(--don-yellow),var(--don-gold) 55%,#c81e2e);color:#2a060b;border:1px solid var(--don-gold)}
.ghost-btn,.decision-btn{background:linear-gradient(180deg,var(--don-red),var(--don-red-dark));border-color:var(--don-gold);color:var(--don-ink)}
.panel{border-color:var(--don-gold);background:linear-gradient(180deg,rgba(61,6,13,.98),rgba(14,4,8,.98))}
.panel-head{background:linear-gradient(180deg,rgba(61,6,13,.99),rgba(61,6,13,.94))}
.panel-head h3,.char-name,.item-card b{color:var(--don-yellow)}
.close-x{background:radial-gradient(circle at 35% 30%,var(--don-yellow),var(--don-red) 75%);border-color:var(--don-gold);color:#2a060b;font-size:20px}
.char-face,.dlg-avatar,.dlg-hero{border-color:var(--don-gold);box-shadow:0 8px 24px rgba(143,18,32,.65)}
.speech,.dlg-bubble,.chat-msg.in{background:rgba(61,6,13,.92);border-color:rgba(245,197,66,.7);color:var(--don-ink)}
.chat-msg.out{background:linear-gradient(180deg,var(--don-red),var(--don-red-dark));border-color:var(--don-gold)}
.char-card,.item-card,.applicant-card,.skill-tree,.skill-option{background:linear-gradient(180deg,rgba(61,6,13,.96),rgba(16,5,9,.96));border-color:rgba(245,197,66,.7)}
.char-card span{color:var(--don-yellow)}
.rank{background:radial-gradient(circle at 35% 30%,#fff3d6,var(--don-yellow) 55%,var(--don-red));color:#2a060b;border:1px solid var(--don-gold)}
.list-row,.unit-row{border-bottom-color:rgba(245,197,66,.35)}
input,select{border-color:var(--don-gold);background:#1c0509;color:var(--don-ink)}
/* شاشة العصابة: تصميم دائري أصفر/ذهبي مع أحمر، صفحات وأسهم */
.gang-head{text-align:center;margin:2px 0 10px}
.gang-head h4{margin:0;font-size:26px;letter-spacing:1px;color:var(--don-yellow);text-shadow:0 3px 14px rgba(143,18,32,.9)}
.gang-head .gang-sub{color:var(--don-ink);font-weight:800;margin-top:3px}
.gang-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:10px 0}
.gang-stat{border:1px solid var(--don-gold);border-radius:14px;padding:8px 4px;text-align:center;background:linear-gradient(180deg,rgba(143,18,32,.85),rgba(61,6,13,.95));font-weight:900;color:var(--don-yellow)}
.gang-stat small{display:block;color:var(--don-ink);font-weight:800}
.gang-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.gang-member{border:2px solid var(--don-gold);border-radius:18px;padding:12px 8px 10px;background:linear-gradient(180deg,rgba(61,6,13,.97),rgba(10,4,8,.97));color:var(--don-ink);cursor:pointer;text-align:center;box-shadow:0 10px 26px rgba(0,0,0,.65)}
.gang-member:active{transform:scale(.97)}
.gang-portrait{width:104px;height:104px;margin:0 auto 8px;border-radius:50%;border:4px solid var(--don-yellow);outline:3px solid var(--don-red);background-size:contain;background-repeat:no-repeat;background-position:center top;background-color:#0d0d0f;box-shadow:0 0 0 4px rgba(245,197,66,.25),0 12px 28px rgba(0,0,0,.75)}
.gang-member b{display:block;color:var(--don-yellow);font-size:16px;line-height:1.45}
.gang-member small{display:block;color:#ffe9a8;line-height:1.6;font-weight:700}
.gang-member .gang-pwr{margin-top:6px;border-top:1px solid rgba(245,197,66,.55);padding-top:6px;color:var(--don-yellow);font-weight:900}
.gang-pager{display:flex;align-items:center;justify-content:center;gap:7px;margin-top:13px;flex-wrap:wrap}
.gang-arrow{min-width:58px;min-height:50px;border-radius:14px;border:2px solid var(--don-gold);background:linear-gradient(180deg,var(--don-yellow),#d9a521 55%,var(--don-red));color:#2a060b;font-size:22px;font-weight:900;cursor:pointer}
.gang-arrow:disabled{opacity:.35;cursor:default}
.gang-page-num{min-width:42px;min-height:42px;border-radius:50%;border:1px solid var(--don-gold);background:rgba(61,6,13,.95);color:var(--don-ink);font-weight:900;cursor:pointer}
.gang-page-num.on{background:radial-gradient(circle at 35% 30%,#fff3d6,var(--don-yellow) 55%,var(--don-red));color:#2a060b}
.gang-page-label{text-align:center;color:var(--don-yellow);font-weight:900;margin-top:7px}

/* v3.6 — شاشة نتيجة عربية منفصلة + ضبط كل الشاشات والصور بلا ضغط أو قص */
.overlay{padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
.panel{width:min(560px,100%);max-height:calc(100dvh - 16px);display:flex;flex-direction:column;overflow:hidden}
.panel-head{position:static;flex:none}
.panel-scroll,#listBody{flex:0 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;padding-bottom:8px}
.panel-actions{position:static;flex:none;margin-top:8px;padding:8px 0 2px;background:transparent}
#loginPanel{display:block;overflow-y:auto}
.char-row{display:grid;grid-template-columns:clamp(104px,31vw,148px) minmax(0,1fr);align-items:start;gap:12px}
.char-face{width:100%;height:auto;min-height:0;aspect-ratio:3/4;background-size:500% auto;background-repeat:no-repeat}
.applicant-card .char-face{width:100%}
.chars-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.char-card .cf{height:auto;aspect-ratio:4/3;background-size:500% auto;background-repeat:no-repeat}
.char-card span{overflow-wrap:anywhere;line-height:1.45}
.items-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.item-card img{aspect-ratio:4/3;object-fit:cover;object-position:center}
.dlg-hero{height:clamp(190px,30dvh,270px);min-height:0;background-size:contain;background-position:center}
.dlg-avatar{background-size:500% auto;background-repeat:no-repeat}
.gang-portrait{width:clamp(84px,26vw,104px);height:auto;aspect-ratio:1;background-size:500% auto;background-repeat:no-repeat}
.gang-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.bubble{max-width:min(150px,42vw)}
.decision-btn,.gold-btn,.ghost-btn{overflow-wrap:anywhere}
#bottomBtns{max-width:calc(100vw - 12px);overflow-x:auto;padding-bottom:2px}
#resultOverlay{z-index:80;background:rgba(3,2,6,.72)}
#resultPanel{width:min(520px,100%);text-align:center}
.result-reply{background:rgba(61,6,13,.94);border:1px solid rgba(245,197,66,.75);border-radius:16px;padding:14px;line-height:1.75;font-size:16px}
.result-reply b{color:#ffd968;display:block;margin-bottom:4px}
.result-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}
.result-metric{border:1px solid rgba(245,197,66,.7);border-radius:15px;padding:11px 6px;background:linear-gradient(180deg,rgba(143,18,32,.9),rgba(48,8,16,.96))}
.result-metric:last-child{grid-column:1/-1}
.result-metric span{display:block;color:#fff3d6;font-weight:800}
.result-metric b{display:block;color:#ffd968;font-size:25px;line-height:1.35;direction:ltr}
.result-metric small{color:#ffe9a8;font-weight:700}
.result-note{color:#ffe9a8;line-height:1.65;margin:11px 2px 0}
#resultOk{width:100%;min-height:56px;font-size:24px}
#resultPanel .close-x{width:50px;height:50px;flex:none;font-size:25px;font-weight:900;border:3px solid #f5c542;box-shadow:0 6px 18px rgba(0,0,0,.45)}
@media (max-width:420px){
 .panel{padding:10px}.panel-head{margin:-10px -10px 8px;padding:9px 10px 5px}
 .char-row{grid-template-columns:clamp(92px,30vw,118px) minmax(0,1fr);gap:9px}
 .speech,.dlg-bubble{font-size:14.5px;line-height:1.6}
 .items-grid{grid-template-columns:1fr 1fr;gap:7px}
 .skill-options{grid-template-columns:1fr}
 #topbar{gap:3px}.res{font-size:11px;padding:4px 7px}#logoBox{padding:2px 7px 2px 3px}
}
@media (max-height:620px){
 .dlg-hero{height:150px}.char-face{aspect-ratio:1}
 .char-card .cf{aspect-ratio:16/10}.gang-portrait{width:72px}
}

/* تعديل محمد: كتابة المباني بلا خلفية، أجواء نهارية فقط، خريطة مضيئة دائمًا */
.b-label{background:none!important;border:0!important;border-radius:0;padding:0;color:#fff;
 -webkit-text-stroke:.35px rgba(0,0,0,.55);
 text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 6px rgba(0,0,0,.85),1px 0 2px rgba(0,0,0,.8),-1px 0 2px rgba(0,0,0,.8)}
.b-label small{color:#ffd968;-webkit-text-stroke:.25px rgba(0,0,0,.5);
 text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 6px rgba(0,0,0,.85)}
.walker .wname{background:none;border:0;text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 6px rgba(0,0,0,.85)}
#mapImg,#mapTiles img{filter:brightness(1.13) saturate(1.08) contrast(1.03)!important}
#ambience{background:linear-gradient(180deg,rgba(255,244,190,.08),transparent 45%)!important}
#vignette{background:none!important;box-shadow:none!important}

#vignette{background:none;box-shadow:none}
.b-label{background:none;border:none;box-shadow:none;text-shadow:0 1px 3px #000,0 0 7px rgba(0,0,0,.85),1px 0 0 rgba(0,0,0,.6),-1px 0 0 rgba(0,0,0,.6)}
/* v3.7 daylight harmony with approved day map: warm cream + red + yellow */
.panel{background:linear-gradient(180deg,rgba(255,248,225,.98),rgba(255,226,155,.98));border-color:#c8102e;color:#3a1208;box-shadow:0 14px 44px rgba(120,40,0,.35)}
.panel h2,.panel h3{color:#8f0f22}.panel .muted{color:#6b3a1a}
.card,.char-card,.item,.skill-card,.applicant{background:rgba(255,251,238,.96);color:#3a1208;border-color:rgba(200,16,46,.45)}
.char-card{color:#3a1208}.dlg{background:rgba(255,248,225,.95);color:#3a1208;border-color:#c8102e}
.result-card{background:linear-gradient(165deg,rgba(255,248,225,.99),rgba(255,216,140,.98));border-color:#c8102e;color:#3a1208}
input,select{background:#fffdf4;color:#3a1208;border-color:#c8102e}
#overlay,#resultOverlay{background:rgba(90,30,5,.45)}

/* v3.10: لوحة حوار ونتيجة بارتفاع ثابت ومكان ثابت — لا قفزة لفوق عند إضافة رسائل */
#scenarioOverlay .panel,#resultPanel,#listOverlay .panel.dialogue-panel{height:min(calc(100dvh - 16px),780px)}
#scenarioOverlay .panel-scroll,#resultPanel .panel-scroll,#listOverlay .panel.dialogue-panel #listBody{flex:1 1 auto;min-height:0}
.chat-log{min-height:0}
.chat-msg.out{min-height:44px}
.dlg-bubble{min-height:88px}
#scenarioOverlay .speech{min-height:74px}

/* v3.11: كتابة حوار واضحة — نص غامق على الكريمي وأبيض دافئ على الغامق، خط أكبر وتباين عالٍ */
.panel .info-line{color:#3a1208;font-size:15.5px;font-weight:700;line-height:1.75}
.panel .muted{color:#4a2410;font-weight:700}
.panel .char-name{color:#7a0c1e;font-size:19px;font-weight:900}
.panel-head h3{color:#ffe9a8;font-size:20px;font-weight:900;text-shadow:0 1px 3px rgba(0,0,0,.65)}
.panel .speech,.panel .dlg-bubble,.panel .chat-msg{font-size:16.5px;line-height:1.75;font-weight:700;color:#fff8e1}
.panel .dlg-bubble small{color:#ffd968;font-size:14px;font-weight:900}
.panel .chat-msg b{color:#ffd968}
.panel .decision-btn{font-size:16px;font-weight:900;color:#fff3d6;min-height:48px;line-height:1.5}
.panel .decision-btn small{color:#ffe9a8;font-size:13px;font-weight:800}
.panel .dlg-choose{color:#7a0c1e;font-size:16px;font-weight:900}
.result-reply{color:#fff8e1;font-size:17px;font-weight:700}
.result-note{color:#3a1208;font-size:15.5px;font-weight:800}

/* v3.11: ألوان نتيجة القرار المعتمدة — أسود وذهبي وأحمر غامق */
#resultPanel{background:linear-gradient(180deg,#0a0a0c,#17110a 55%,#0a0a0c);border:2px solid #f5c542;color:#fff8e1}
#resultPanel .panel-head{background:linear-gradient(180deg,#4d0a14,#2a060b);border-bottom:2px solid #f5c542}
#resultTitle{color:#ffd968}
#resultPanel .result-reply{background:linear-gradient(180deg,#1c1410,#0d0d0f);border:1.5px solid #f5c542;color:#fff8e1}
#resultPanel .result-reply b{color:#ffd968}
#resultPanel .result-metric{background:linear-gradient(180deg,#5c0e1a,#2a060b);border:1.5px solid #f5c542;color:#fff8e1}
#resultPanel .result-metric span{color:#fff3d6}
#resultPanel .result-metric b{color:#ffd968}
#resultPanel .result-metric small{color:#ffe9a8}
#resultPanel .result-note{color:#ffe9a8}
#resultOk{background:linear-gradient(180deg,#ffd968,#f5c542 55%,#b8860b);color:#1a0d02;border:1.5px solid #ffe9a8}

/* v3.11: نموذج الحوار المعتمد — أسود وذهبي وأحمر غامق، اسم فوق و✕ وصورة كبيرة وفقاعات وأزرار صغيرة */
#scenarioOverlay .panel,#listOverlay .panel.dialogue-panel{background:linear-gradient(180deg,#0a0a0c,#17110a 55%,#0a0a0c);border:2px solid #f5c542;color:#fff8e1}
#scenarioOverlay .panel-head,#listOverlay .panel.dialogue-panel .panel-head{background:linear-gradient(180deg,#4d0a14,#2a060b);border-bottom:2px solid #f5c542}
#scenarioOverlay .char-name,#listOverlay .panel.dialogue-panel .char-name{color:#ffd968}
#scenarioOverlay .info-line,#listOverlay .panel.dialogue-panel .info-line{color:#ffe9a8}
#scenarioOverlay .speech,#listOverlay .panel.dialogue-panel .dlg-bubble,#listOverlay .panel.dialogue-panel .chat-msg.in{background:linear-gradient(180deg,#1c1410,#0d0d0f);border:1.5px solid #f5c542;color:#fff8e1}
#scenarioOverlay .chat-msg.out,#listOverlay .panel.dialogue-panel .chat-msg.out{background:linear-gradient(180deg,#5c0e1a,#2a060b);border:1.5px solid #f5c542;color:#fff8e1}
#scenarioOverlay .decision-btn,#listOverlay .panel.dialogue-panel .decision-btn{background:linear-gradient(180deg,#7a1220,#4d0a14);border:1.5px solid #f5c542;color:#fff3d6;min-height:44px;font-size:15px}
#listOverlay .panel.dialogue-panel .dlg-hero{border:2px solid #f5c542;border-radius:16px}
#scenarioOverlay .char-face{border:2px solid #f5c542;border-radius:16px}
#listOverlay .panel.dialogue-panel .dlg-choose{color:#ffd968}
#listOverlay .panel.dialogue-panel .dlg-prestige{color:#ffe9a8}

/* v3.13: وشوش كاملة بلا قص ولا تمديد — خلية واحدة من الشريط بنسبة أصلية */
.char-face,.dlg-avatar,.char-card .cf,.gang-portrait{background-size:500% auto;background-repeat:no-repeat;background-position:center top}
.dlg-hero{background-size:500% auto;background-repeat:no-repeat;background-position:center top;background-color:#0d0d0f}

/* v3.13 مراجعة صور شاملة: مقتنيات مربعة كاملة، كروت وش كامل، صورة حوار أكبر */
.item-card img{aspect-ratio:1/1;object-fit:contain;object-position:center;background:#0d0d0f}
.char-card .cf{aspect-ratio:1/1}
.dlg-hero{height:clamp(260px,38dvh,340px)}
#logoBox img,#loginPanel img{object-fit:contain;background:#0d0d0f}

/* v3.18 صور حوار ملائمة: بورتريه معقول الحجم في النص، وش كامل بنسبة أصلية بلا تكبير مقصوص، ومساحة للرسائل والأزرار */
.dlg-hero{width:min(112px,30vw);height:auto;aspect-ratio:1/2;margin-inline:auto;background-size:500% auto;background-repeat:no-repeat;background-position:center top}
@media (max-height:620px){.dlg-hero{width:min(84px,26vw);height:auto}}
.dlg-hero .plate{top:auto;bottom:8px;padding:4px 10px}.dlg-hero .plate b{font-size:15px}

/* v3.19 تباين المربعات الحمرا/الغامقة: نص كريمي واضح في كل الشاشات، لا نص غامق على أحمر غامق */
.applicant-card,.skill-tree,.skill-option,.item-card,.char-card,.gang-member,.gang-stat,.crown-result,.result-metric{color:#fff8e1}
.applicant-card .info-line,.skill-tree .info-line,.skill-option .info-line,.item-card .info-line{color:#ffe9a8}
.applicant-card .char-name,.skill-tree h4,.item-card b,.char-card span,.gang-member b{color:#ffd968}
.applicant-card .speech{background:rgba(0,0,0,.45);color:#fff8e1}
.applicant-card small,.skill-option small,.item-card small,.gang-member small,.gang-stat small,.list-row small,.unit-row small{color:#ffe9a8}
.applicant-actions .gold-btn{background:linear-gradient(180deg,#8f1220,#5c0a14);color:#fff3d6;border:1.5px solid #f5c542}
.applicant-actions .ghost-btn{background:linear-gradient(180deg,#2a0d12,#14060a);color:#ffe9a8;border:1.5px solid #f5c542}
.gold-btn{background:linear-gradient(180deg,#ffd968,#f5c542 60%,#d9a521);color:#2a060b}
.decision-btn,.ghost-btn,.side-btn{color:#fff3d6}

/* v3.19 مراجعة شاملة: فقاعة كلام المبنى غامقة بنص كريمي، وصفوف الخلفية الفاتحة بنص غامق واضح */
.panel .speech{background:linear-gradient(180deg,rgba(61,6,13,.96),rgba(16,5,9,.96));color:#fff8e1;border:1.5px solid #f5c542}
.list-row small,.unit-row small{color:#5a2a10;font-weight:700}
.panel .muted{color:#4a2410}
#settingsOverlay .info-line,#leaderboardOverlay .info-line{color:#3a1208}

/* v3.20 التصميمان المعتمدان: كل شاشات المباني والحوار أسود/دهبي/أحمر غامق، كتابة كريمي واضحة، بورتريه بإطار دهبي ووش كامل */
.panel{background:linear-gradient(180deg,#0a0a0c,#17110a 55%,#0a0a0c);border:2px solid #f5c542;color:#fff8e1;box-shadow:0 14px 44px rgba(0,0,0,.65)}
.panel-head{background:linear-gradient(180deg,#4d0a14,#2a060b);border-bottom:2px solid #f5c542}
.panel h2,.panel h3,.panel-head h3{color:#ffd968}
.panel .info-line{color:#ffe9a8}
.panel .muted{color:#f3d98b}
.panel .char-name{color:#ffd968}
.panel .dlg-choose{color:#ffd968}
.list-row small,.unit-row small{color:#ffe9a8}
.list-row,.unit-row{color:#fff8e1;border-bottom-color:rgba(245,197,66,.35)}
input,select{background:#14060a;color:#fff8e1;border:1.5px solid #f5c542}
.char-face,.dlg-hero{border:2px solid #f5c542;border-radius:90px 90px 16px 16px;box-shadow:0 0 0 3px rgba(143,18,32,.8),0 10px 26px rgba(0,0,0,.65)}
.dlg-bubble,.chat-msg.in{background:linear-gradient(180deg,#1c1410,#0d0d0f);border:1.5px solid #f5c542;color:#fff8e1}
.decision-btn.wide-choice{background:linear-gradient(180deg,#8f1220,#5c0a14 60%,#3d060d);border:1.5px solid #f5c542;color:#fff3d6}
.gang-head h4,.gang-sub{color:#ffe9a8}
#settingsOverlay .info-line,#leaderboardOverlay .info-line{color:#ffe9a8}
.result-note{color:#ffe9a8}

/* v3.21 ضبط شامل أخير: بورتريه مبنى/متقدم بنسبة الخلية الأصلية وش كامل، مساحات متوازنة، أزرار داخل الشاشة، تمرير بلا قص */
.char-row{grid-template-columns:clamp(84px,26vw,104px) minmax(0,1fr);gap:11px}
.char-face{aspect-ratio:1/2}
.panel{width:min(560px,100%);max-height:calc(100dvh - 16px)}
.panel-scroll,#listBody{overflow-y:auto;overflow-x:hidden;min-height:0}
.panel-actions{flex:none}
.decision-btn,.gold-btn,.ghost-btn{overflow-wrap:anywhere;min-height:46px}
@media (max-width:420px){.char-row{grid-template-columns:clamp(76px,24vw,92px) minmax(0,1fr)}}

/* v3.23 تحسينات مستلهمة بفكرتنا: حوار سينمائي ومهام فصل ودرجات قوات وكاميرا أقرب */
#missionBar{position:absolute;bottom:64px;inset-inline:8px;z-index:19;display:flex;align-items:center;gap:8px;
background:linear-gradient(180deg,rgba(20,10,8,.94),rgba(8,5,8,.94));border:1.5px solid #f5c542;border-radius:14px;
padding:7px 10px;color:#fff8e1;font-weight:800;font-size:13.5px;box-shadow:0 8px 22px rgba(0,0,0,.65)}
#missionBar .mb-text{flex:1;line-height:1.5;color:#fff8e1}
#missionBar .mb-text small{display:block;color:#ffd968}
#missionBar button{flex:none;min-height:40px}
.quest-mark{position:absolute;z-index:9;transform:translate(-50%,-100%) scale(var(--inv,1));transform-origin:50% 100%;
width:44px;height:44px;border-radius:50%;border:3px solid #fff3d6;pointer-events:none;
background:radial-gradient(circle at 35% 30%,#fff3d6,#f5c542 55%,#b8860b);color:#5c0a14;
display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:900;
box-shadow:0 0 0 5px rgba(245,197,66,.35),0 8px 20px rgba(0,0,0,.65);animation:questPulse 1.3s ease-in-out infinite}
@keyframes questPulse{0%,100%{box-shadow:0 0 0 3px rgba(245,197,66,.45),0 8px 20px rgba(0,0,0,.65)}50%{box-shadow:0 0 0 11px rgba(245,197,66,.12),0 8px 20px rgba(0,0,0,.65)}}
.quest-finger{position:absolute;z-index:10;transform:translate(-50%,0) scale(var(--inv,1));transform-origin:50% 0;
font-size:34px;pointer-events:none;filter:drop-shadow(0 4px 8px rgba(0,0,0,.7));animation:fingerTap 1s ease-in-out infinite}
@keyframes fingerTap{0%,100%{margin-top:0}50%{margin-top:10px}}
.walker{width:22px;height:42px;margin:-21px 0 0 -11px;filter:drop-shadow(0 5px 4px rgba(0,0,0,.55))}
.walker .head{width:11px;height:11px}.walker .body{width:15px;height:17px}.walker .legs i{width:4.5px;height:11px}
.walker .wname{font-size:11.5px}
.meet-bubble{position:absolute;z-index:8;transform:translate(-50%,-130%) scale(var(--inv,1));transform-origin:50% 100%;
background:rgba(10,8,12,.92);border:1.5px solid #f5c542;border-radius:12px;padding:3px 9px;color:#fff8e1;
font-weight:900;font-size:13px;pointer-events:none;animation:bubblePulse 1.8s ease-in-out infinite}
.tier-head{display:flex;align-items:center;gap:8px;margin:12px 0 7px;color:#ffd968;font-weight:900;font-size:16px}
.tier-head::after{content:"";flex:1;height:1.5px;background:linear-gradient(90deg,#f5c542,transparent)}
.tier-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.tier-card{border:1.5px solid #f5c542;border-radius:14px;padding:9px;background:linear-gradient(180deg,rgba(61,6,13,.96),rgba(12,6,10,.97));color:#fff8e1}
.tier-card.locked{filter:grayscale(.85);opacity:.72}
.tier-card .tc-icon{font-size:30px;line-height:1.2}.tier-card .tc-photo{position:relative;width:100%;aspect-ratio:4/5;border-radius:11px;overflow:hidden;background:#05051f;border:1px solid rgba(245,197,66,.65);margin-bottom:7px}.tier-card .tc-photo img{display:block;width:100%;height:100%;object-fit:contain;object-position:center}.tier-card .tc-lock{position:absolute;inset-inline-end:6px;top:6px;background:rgba(5,5,20,.88);border:1px solid #f5c542;border-radius:999px;padding:2px 7px;font-size:15px;line-height:1.3}
.tier-card b{color:#ffd968;display:block;line-height:1.5}
.tier-card small{display:block;color:#ffe9a8;line-height:1.6;font-weight:700}
.tier-card input{width:100%;min-height:44px;margin:6px 0 0;text-align:center;font-size:17px;font-weight:900}
.camp-line{border:1.5px solid #f5c542;border-radius:13px;padding:9px 11px;margin:8px 0;color:#fff8e1;
background:linear-gradient(180deg,rgba(20,14,8,.96),rgba(10,6,10,.96));font-weight:800;line-height:1.65}
.camp-line b{color:#ffd968}
.cine-stage{position:relative;min-height:52dvh;border-radius:16px;overflow:hidden;border:2px solid #f5c542;
background:linear-gradient(180deg,rgba(10,6,12,.25),rgba(8,5,10,.55))}
.cine-char{position:absolute;bottom:86px;inset-inline-start:8%;width:min(190px,52vw);aspect-ratio:1/2;
background-size:contain;background-repeat:no-repeat;background-position:center bottom;
filter:drop-shadow(0 14px 18px rgba(0,0,0,.75));animation:cineSlide .55s ease both}
.cine-char.boss-side{inset-inline-start:auto;inset-inline-end:8%}
@keyframes cineSlide{from{opacity:0;transform:translateX(34px)}to{opacity:1;transform:none}}
.cine-bar{position:absolute;inset-inline:0;bottom:0;background:linear-gradient(180deg,rgba(16,12,14,.96),rgba(5,4,7,.98));
border-top:2px solid #f5c542;padding:10px 14px 12px;color:#fff8e1;min-height:86px}
.cine-bar .cine-name{color:#ffd968;font-weight:900;font-size:17px;text-align:center;margin-bottom:4px}
.cine-bar .cine-text{font-size:16.5px;line-height:1.7;font-weight:700;color:#fff8e1;min-height:52px}
.cine-next{position:absolute;bottom:8px;inset-inline-start:14px;background:none;border:0;color:#ffd968;
font-size:24px;font-weight:900;cursor:pointer;animation:fingerTap 1s ease-in-out infinite;padding:6px}
.cine-paper{position:absolute;inset-inline:10%;top:34%;background:linear-gradient(180deg,#fff8e1,#f3dfae);
color:#3a2410;border:2px solid #b8860b;border-radius:8px;padding:16px;text-align:center;
font-size:17px;font-weight:800;line-height:1.8;box-shadow:0 16px 40px rgba(0,0,0,.7);animation:cineSlide .5s ease both}
.cine-choices{position:absolute;inset-inline:8%;top:30%;display:grid;gap:9px;z-index:5}
#listOverlay .panel.dialogue-panel{position:relative}
#listOverlay .panel.dialogue-panel #listActions{position:absolute;inset-inline:14px;top:44%;z-index:6;
display:grid;gap:8px;background:transparent;padding:0;margin:0}
#listOverlay .panel.dialogue-panel #listActions:empty{display:none}
#listOverlay .panel.dialogue-panel #listActions .info-line{background:rgba(8,5,10,.94);border:1.5px solid #f5c542;
border-radius:13px;padding:10px;color:#fff8e1}
.mission-row{display:grid;grid-template-columns:auto 1fr auto;gap:9px;align-items:center;padding:10px 2px;
border-bottom:1px solid rgba(245,197,66,.35);color:#fff8e1}
.mission-row small{display:block;color:#ffe9a8;line-height:1.6;font-weight:700}
.mission-row button{min-height:44px}
@media (prefers-reduced-motion:reduce){.quest-mark,.quest-finger,.cine-char,.cine-paper,.cine-next{animation:none}}

/* v3.24 إصلاح عيوب لقطات محمد: حوار سينمائي وش كامل بلا فراغ أسود،
   طبقة الرد لا تغطي الفقاعات، أسماء كروت بتباين واضح، شريط مهمة بزر استلام */
.cine-stage{min-height:46dvh;background-image:linear-gradient(180deg,rgba(10,6,12,.18),rgba(8,5,10,.42)),url(/img/map-v333-lo.webp?v=46);background-size:cover;background-position:center}
.panel[data-scene="hospital"] .cine-stage{background-image:linear-gradient(180deg,rgba(4,24,24,.25),rgba(8,5,10,.45)),url(/img/hospital.webp?v=41),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="court"] .cine-stage{background-image:linear-gradient(180deg,rgba(24,16,6,.25),rgba(8,5,10,.45)),url(/img/court.webp?v=41),url(/img/map-v333-lo.webp?v=46)}
.panel[data-scene="police"] .cine-stage{background-image:linear-gradient(180deg,rgba(4,8,24,.25),rgba(8,5,10,.45)),url(/img/police.webp?v=41),url(/img/map-v333-lo.webp?v=46)}
.cine-char,.dlg-hero.cine-char{width:min(150px,44vw);height:min(280px,calc(46dvh - 112px));aspect-ratio:auto;bottom:90px;inset-inline-start:6%;margin:0;border:0;border-radius:0;box-shadow:none;background-color:transparent;min-height:0}
.cine-char.boss-side{inset-inline-start:auto;inset-inline-end:6%}
#listOverlay .panel.dialogue-panel #listActions{position:static;inset-inline:auto;top:auto;z-index:auto;margin-top:8px}
.ok-gold-btn{grid-column:1/-1;display:block;width:calc(100% - 8px);margin:10px auto 2px;min-height:76px;border-radius:999px;border:3px solid #fff3b0;cursor:pointer;
background:linear-gradient(180deg,#fff3a6 0%,#ffd968 28%,#f5b921 62%,#c98208 100%);color:#1a0d02;font-size:32px;font-weight:900;line-height:1.2;
box-shadow:inset 0 3px 8px rgba(255,255,255,.85),inset 0 -8px 14px rgba(122,72,0,.45),0 10px 26px rgba(245,197,66,.38)}
.ok-gold-btn:active{transform:scale(.985)}
.cine-bar .ok-gold-btn{min-height:64px;font-size:28px;margin-top:8px}
.char-card{background:linear-gradient(180deg,rgba(61,6,13,.96),rgba(16,5,9,.96))}
.char-card span{display:block;background:linear-gradient(180deg,#5c0e1a,#2a060b);color:#fff3d6;padding:7px 3px;font-weight:900}
.gang-member b,.item-card b,.applicant-card .char-name{color:#fff3d6}
#missionBarBtn{min-height:44px;font-size:14.5px;padding:8px 14px}
#missionBarBtn:disabled{opacity:.55}
#listOverlay .panel.dialogue-panel .dlg-hero.cine-char{border:0;border-radius:0;box-shadow:none;background-color:transparent}
/* v3.25 إصلاحات مراجعة: أرقام باتجاه LTR جوه العربي، شريط علوي صف
   واحد مدمج، أزرار سفلية فوق منطقة الأمان، وكانفس أشخاص 3D */
.res span,.b-label small,.mission-row small,.list-row small,.info-line b{direction:ltr;unicode-bidi:isolate}
#topbar{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;padding-top:calc(env(safe-area-inset-top) + 5px)}
#topbar::-webkit-scrollbar{display:none}
#topbar .res{flex:none}
@media (max-width:520px){#logoBox b{display:none}#logoBox{padding:2px}.res{padding:4px 7px;font-size:11.5px;gap:3px}.res .res-lbl{display:none}.round-btn{width:34px;height:34px}}
#bottomBtns{bottom:calc(env(safe-area-inset-bottom) + 6px)}
#missionBar{bottom:calc(env(safe-area-inset-bottom) + 66px)}
#msg{top:calc(env(safe-area-inset-top) + 58px)}
#people3d{position:absolute;inset:0;width:100%;height:100%;z-index:7;pointer-events:none} /* بلا width/height كان الكانفس يُعرض بحجم buffer × كثافة البكسل فالأشخاص عملاقة وأسماؤهم منفصلة */
#peopleNames{position:absolute;inset:0;z-index:7;pointer-events:none;overflow:hidden}
.pname{position:absolute;z-index:7;pointer-events:none;transform:translate(-50%,-100%);font-size:11px;font-weight:800;white-space:nowrap;color:#ffe9a8;text-shadow:0 1px 3px #000,0 0 6px #000}
.meet3d{position:absolute;z-index:8;pointer-events:none;transform:translate(-50%,-100%);background:rgba(16,10,8,.92);border:1px solid #f5c542;color:#fff3d6;border-radius:12px;padding:3px 9px;font-size:12px;font-weight:800;white-space:nowrap}
.chars-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(86px,1fr));gap:8px}

/* v3.31 التصميم المعتمد المقتبس من الكارت الأصفر: أسود وأصفر ذهبي وكريمي،
   إطار درع مزخرف وغار وشارة مستوى، شيك بملامح لعبة على كل الشاشات */
:root{--y-black:#0a0906;--y-panel:#12100a;--y-gold:#f5b921;--y-yellow:#ffd23e;--y-deep:#b8860b;--y-cream:#fff6dd;--y-cream2:#f7e7bd;--y-ink:#2a1c05}
.panel{background:linear-gradient(180deg,#17130a,#0a0906 45%,#14100a)!important;border:2.5px solid var(--y-gold)!important;border-radius:22px!important;color:var(--y-cream)!important;
box-shadow:0 0 0 2px #000,0 0 0 4px rgba(245,185,33,.35),inset 0 0 0 1.5px rgba(255,210,62,.55),inset 0 0 42px rgba(245,185,33,.12),0 22px 60px rgba(0,0,0,.85)!important}
.panel-head{background:linear-gradient(180deg,#1d180c,#0a0906)!important;border-bottom:2px solid var(--y-gold)!important;justify-content:center}
.panel-head h3{color:var(--y-yellow)!important;text-align:center;font-size:22px!important;font-weight:900;letter-spacing:.5px;text-shadow:0 2px 0 #000,0 0 16px rgba(255,210,62,.55)}
.panel-head h3::before{content:"❧ ";color:var(--y-gold)}
.panel-head h3::after{content:" ❦";color:var(--y-gold)}
.close-x{background:radial-gradient(circle at 35% 30%,#fff3a6,var(--y-yellow) 45%,var(--y-deep))!important;border:2px solid #fff3b0!important;color:#1a0d02!important;box-shadow:0 4px 14px rgba(0,0,0,.6),inset 0 2px 4px rgba(255,255,255,.8)}
.panel .info-line{color:var(--y-cream2)!important}
.panel .muted{color:#e8d5a0!important}
.panel .char-name{color:var(--y-yellow)!important;font-size:20px!important}
.char-face,.dlg-hero,.dlg-avatar{border:2.5px solid var(--y-gold)!important;box-shadow:0 0 0 2px #000,0 0 0 4px rgba(245,185,33,.4),0 12px 30px rgba(0,0,0,.75)!important}
.speech,.dlg-bubble,.chat-msg.in,.result-reply,.cine-paper{background:linear-gradient(180deg,#fffaf0,var(--y-cream) 55%,var(--y-cream2))!important;color:var(--y-ink)!important;border:2px solid var(--y-deep)!important;box-shadow:inset 0 0 0 1.5px rgba(184,134,11,.45),0 8px 20px rgba(0,0,0,.5)!important}
.speech b,.dlg-bubble small,.chat-msg.in b,.result-reply b{color:#8a5a00!important}
.chat-msg.out{background:linear-gradient(180deg,#ffe27a,var(--y-gold) 60%,#d99a12)!important;color:#241503!important;border:2px solid #fff3b0!important}
.chat-msg.out b{color:#5c3d00!important}
.decision-btn,.ghost-btn{background:linear-gradient(180deg,#241c0e,#100d07)!important;border:2px solid var(--y-gold)!important;color:var(--y-cream)!important;box-shadow:inset 0 1px 0 rgba(255,210,62,.45),0 6px 16px rgba(0,0,0,.55)}
.decision-btn small,.ghost-btn small{color:#e8d5a0!important}
.decision-btn.wide-choice .ic{background:radial-gradient(circle at 35% 30%,#fff3a6,var(--y-yellow) 55%,var(--y-deep))!important;color:#1a0d02;border-color:#fff3b0!important}
.gold-btn,.ok-gold-btn,#resultOk{background:linear-gradient(180deg,#fff3a6,#ffd23e 35%,#f5b921 68%,#c98208)!important;color:#1a0d02!important;border:2px solid #fff3b0!important;
box-shadow:inset 0 3px 8px rgba(255,255,255,.85),inset 0 -8px 14px rgba(122,72,0,.45),0 10px 26px rgba(245,185,33,.4)!important}
#listActions .gold-btn{background:linear-gradient(180deg,#fff3a6,#ffd23e 35%,#f5b921 68%,#c98208)!important;color:#1a0d02!important;border:2px solid #fff3b0!important}
#listActions .ghost-btn{background:linear-gradient(180deg,#241c0e,#100d07)!important;color:var(--y-cream)!important;border:2px solid var(--y-gold)!important}
.char-card,.item-card,.applicant-card,.skill-tree,.skill-option,.tier-card,.gang-member,.camp-line{background:linear-gradient(180deg,#fffaf0,var(--y-cream) 60%,var(--y-cream2))!important;color:var(--y-ink)!important;border:2px solid var(--y-deep)!important;box-shadow:inset 0 0 0 1.5px rgba(184,134,11,.4),0 10px 24px rgba(0,0,0,.55)!important}
.char-card span{background:linear-gradient(180deg,#241c0e,#100d07)!important;color:var(--y-yellow)!important}
.item-card b,.applicant-card .char-name,.skill-tree h4,.tier-card b,.gang-member b,.camp-line b{color:#7a5200!important}
.item-card small,.applicant-card small,.skill-option small,.tier-card small,.gang-member small,.gang-stat small{color:#5a430f!important;font-weight:800}
.applicant-card .info-line,.skill-tree .info-line,.skill-option .info-line,.item-card .info-line{color:#4a3608!important}
.applicant-card .speech{background:rgba(255,255,255,.55)!important;color:var(--y-ink)!important}
.skill-option.selected{border-color:#8a5a00!important;box-shadow:0 0 0 2px var(--y-gold) inset,0 10px 24px rgba(0,0,0,.5)!important}
.skill-pips{color:#b8860b!important}
.list-row,.unit-row,.mission-row{color:var(--y-cream)!important;border-bottom:1.5px solid rgba(245,185,33,.4)!important}
.list-row small,.unit-row small,.mission-row small{color:#e8d5a0!important}
.rank{background:radial-gradient(circle at 35% 30%,#fff3a6,var(--y-yellow) 55%,var(--y-deep))!important;color:#1a0d02!important;border:1.5px solid #fff3b0!important}
input,select{background:#fffdf4!important;color:var(--y-ink)!important;border:2px solid var(--y-deep)!important;font-weight:700}
#logoBox,.res{background:linear-gradient(180deg,rgba(20,16,8,.94),rgba(8,7,4,.94))!important;border:1.5px solid var(--y-gold)!important;color:var(--y-cream)!important;box-shadow:inset 0 1px 0 rgba(255,210,62,.4),0 6px 16px rgba(0,0,0,.55)}
.res span{color:var(--y-yellow)!important}
#logoBox b{background:linear-gradient(180deg,#fff3a6,var(--y-yellow) 60%,var(--y-deep))!important;-webkit-background-clip:text!important;background-clip:text!important}
#logoBox img{border-color:var(--y-gold)!important}
.round-btn{background:radial-gradient(circle at 35% 30%,#fff3a6,var(--y-yellow) 50%,var(--y-deep))!important;border:2px solid #fff3b0!important;color:#1a0d02!important}
.side-btn{background:linear-gradient(180deg,#1d180c,#0a0906)!important;border:2px solid var(--y-gold)!important;color:var(--y-cream)!important;border-radius:14px 14px 18px 18px!important;box-shadow:inset 0 1px 0 rgba(255,210,62,.45),0 8px 20px rgba(0,0,0,.65)}
.side-btn i{background:radial-gradient(circle at 35% 30%,#fff3a6,var(--y-yellow) 55%,var(--y-deep))!important;border:1.5px solid #fff3b0!important}
.side-btn.gang-btn{background:radial-gradient(circle at 35% 28%,#fff3a6,var(--y-yellow) 45%,#d99a12 70%,var(--y-deep))!important;border:3px solid #fff3b0!important;color:#1a0d02!important;box-shadow:0 0 0 3px rgba(245,185,33,.35),0 10px 28px rgba(245,185,33,.55)}
#missionBar{background:linear-gradient(180deg,rgba(24,19,10,.97),rgba(10,9,6,.97))!important;border:2px solid var(--y-gold)!important;box-shadow:inset 0 1px 0 rgba(255,210,62,.45),0 12px 30px rgba(0,0,0,.7)}
#missionBar .mb-text{color:var(--y-cream)!important}#missionBar .mb-text small{color:var(--y-yellow)!important}
#msg{background:linear-gradient(180deg,#1d180c,#0a0906)!important;border:2px solid var(--y-gold)!important;color:var(--y-yellow)!important}
#moneyPopup{background:linear-gradient(180deg,#1d180c,#0a0906)!important;border:2.5px solid var(--y-gold)!important}
#moneyPopup b{color:var(--y-cream)!important}#moneyPopup span{color:var(--y-yellow)!important}
.cine-stage{border:2.5px solid var(--y-gold)!important;box-shadow:inset 0 0 0 1.5px rgba(255,210,62,.5)}
.cine-bar{background:linear-gradient(180deg,#17130a,#0a0906)!important;border-top:2.5px solid var(--y-gold)!important}
.cine-bar .cine-name{color:var(--y-yellow)!important}.cine-bar .cine-text{color:var(--y-cream)!important}
.crown-result,.result-metric,.gang-stat{background:linear-gradient(180deg,#241c0e,#100d07)!important;border:2px solid var(--y-gold)!important;color:var(--y-cream)!important}
.crown-result{color:var(--y-yellow)!important}.crown-result small{color:var(--y-cream)!important}
.result-metric b{color:var(--y-yellow)!important}.result-metric span{color:var(--y-cream)!important}.result-metric small{color:#e8d5a0!important}
.result-note{color:#e8d5a0!important}
#resultPanel{background:linear-gradient(180deg,#17130a,#0a0906 55%,#14100a)!important;border:2.5px solid var(--y-gold)!important}
#resultPanel .panel-head{background:linear-gradient(180deg,#1d180c,#0a0906)!important;border-bottom:2px solid var(--y-gold)!important}
#resultTitle{color:var(--y-yellow)!important}
.gang-head h4{color:var(--y-yellow)!important;text-shadow:0 2px 0 #000,0 0 16px rgba(255,210,62,.55)}
.gang-head h4::before{content:"❧ "}.gang-head h4::after{content:" ❦"}
.gang-sub{color:var(--y-cream2)!important}
.gang-portrait{border:4px solid var(--y-yellow)!important;outline:3px solid #000!important;box-shadow:0 0 0 5px rgba(245,185,33,.35),0 12px 28px rgba(0,0,0,.75)!important}
.gang-member .gang-pwr{color:#7a5200!important;border-top-color:rgba(184,134,11,.55)!important}
.gang-arrow,.gang-page-num.on{background:linear-gradient(180deg,#fff3a6,var(--y-yellow) 55%,#d99a12)!important;color:#1a0d02!important;border:2px solid #fff3b0!important}
.gang-page-num{background:#17130a!important;color:var(--y-cream)!important;border:1.5px solid var(--y-gold)!important}
.gang-page-label{color:var(--y-yellow)!important}
.dlg-choose{color:var(--y-yellow)!important}
.dlg-loyal,.dlg-foot{color:#e8d5a0!important}
.dlg-bar{border-color:var(--y-gold)!important}
.dlg-bar i{background:linear-gradient(90deg,var(--y-deep),var(--y-gold),var(--y-yellow))!important}
.dlg-hero .plate{background:linear-gradient(180deg,rgba(24,19,10,.95),rgba(10,9,6,.95))!important;border:2px solid var(--y-gold)!important}
.dlg-hero .plate b{color:var(--y-cream)!important}.dlg-hero .plate small{color:var(--y-yellow)!important}
.typing-dots{background:#17130a!important;border:1.5px solid var(--y-gold)!important;color:var(--y-yellow)!important}
.typing-dots i{background:var(--y-yellow)!important}
.tier-head{color:var(--y-yellow)!important}
.tier-head::after{background:linear-gradient(90deg,var(--y-gold),transparent)!important}
.train-total{color:var(--y-yellow)!important}
#loginPanel img{border:2.5px solid var(--y-gold)!important;box-shadow:0 0 0 3px rgba(245,185,33,.35),0 14px 36px rgba(0,0,0,.75)!important}
#loginPanel h2{background:linear-gradient(180deg,#fff3a6,var(--y-yellow) 60%,var(--y-deep))!important;-webkit-background-clip:text!important;background-clip:text!important}
.bubble{background:linear-gradient(180deg,#fffaf0,var(--y-cream))!important;color:var(--y-ink)!important;border-color:var(--y-deep)!important}
.bubble::after{border-top-color:var(--y-deep)!important}
.meet3d{background:rgba(16,13,7,.94)!important;border-color:var(--y-gold)!important;color:var(--y-cream)!important}
.quest-mark{background:radial-gradient(circle at 35% 30%,#fff3a6,var(--y-yellow) 55%,var(--y-deep))!important;color:#1a0d02!important;border-color:#fff3b0!important}


/* v3.32 إصلاح لقطات موبايل محمد: صور كاملة واضحة بلا خلفية مدينة،
   نص لا يُقص، تباين مهارات، فقاعات وأسماء لا تتداخل، شريط مهمة مدمج */
.panel[data-scene]{background:linear-gradient(180deg,#17130a,#0a0906 55%,#14100a)!important;animation:none!important}
.cine-stage{display:flex;flex-direction:column;min-height:min(62dvh,560px);background:radial-gradient(120% 90% at 50% 0%,#3a2c10 0%,#17130a 55%,#0a0906 100%)!important}
.cine-figure{position:relative;flex:1 1 auto;min-height:300px;overflow:hidden}
.cine-char,.dlg-hero.cine-char{position:absolute;bottom:0;inset-inline-start:50%;transform:translateX(50%);width:min(200px,54vw);height:auto;aspect-ratio:48/76;background-size:contain;background-repeat:no-repeat;background-position:center bottom;background-color:transparent;border:0;box-shadow:none}
[dir="ltr"] .cine-char{transform:translateX(-50%)}
.cine-char.boss-side{inset-inline-start:50%;inset-inline-end:auto}
.cine-choices{top:12px;inset-inline:6%}
.cine-paper{top:16%}
.cine-bar{position:static;flex:none}
.cine-bar .cine-text{min-height:0;overflow-wrap:anywhere}
.char-row{grid-template-columns:clamp(112px,34vw,152px) minmax(0,1fr)}
.char-face{aspect-ratio:48/76;background-size:contain!important;background-position:center!important;background-color:#0d0d0f}
.applicant-card .char-face{background-size:500% auto!important;background-position:center top!important}
.char-card .cf{aspect-ratio:4/5;background-size:contain!important;background-position:center!important;background-color:#0d0d0f}
.dlg-hero{width:min(152px,42vw);aspect-ratio:48/76;background-size:contain!important;background-position:center!important}
.dlg-avatar{width:64px;height:64px;background-size:contain!important;background-position:center!important}
.skill-option b{color:#6b4500!important;font-size:16px}
.skill-option small{color:#4a3608!important}
.skill-tree h4{color:#6b4500!important}
.b-label{background:rgba(10,9,6,.78)!important;border:1.5px solid rgba(245,185,33,.85)!important;border-radius:999px!important;padding:2px 9px!important;color:#fff6dd!important;font-size:clamp(11px,3vw,15px)}
.b-label small{color:#ffd23e!important}
.pname{background:rgba(10,9,6,.72);border:1px solid rgba(245,185,33,.7);border-radius:999px;padding:1px 7px;font-size:10.5px;color:#fff6dd}
.bubble{max-width:min(175px,46vw);font-size:12.5px}
#missionBar{bottom:calc(env(safe-area-inset-bottom) + 72px);padding:6px 8px;font-size:13px}
#missionBar .mb-text{line-height:1.4;min-width:0;overflow-wrap:anywhere}
#bottomBtns{z-index:21}
#msg{top:auto;bottom:calc(env(safe-area-inset-bottom) + 158px)}
.mission-banner{border:2px solid var(--y-gold);border-radius:14px;padding:9px 11px;margin:8px 0;background:linear-gradient(180deg,#241c0e,#100d07);color:var(--y-cream);font-weight:800;line-height:1.65}
.mission-banner b{color:var(--y-yellow)}
@media (max-height:620px){.cine-figure{min-height:230px}.char-face{aspect-ratio:48/76}}

/* v3.32 ضبط لقطات: توسيط الشخصية، أسماء خريطة أصغر، شريط علوي ومهمة مدمجان */
.cine-char,.dlg-hero.cine-char{left:50%!important;right:auto!important;inset-inline-start:auto!important;transform:translateX(-50%)!important}
.b-label{font-size:clamp(10px,2.7vw,13.5px);padding:1px 7px!important;line-height:1.3}
.b-label small{display:inline;margin-inline-start:4px;font-size:.85em}
#missionBar{font-size:12.5px;padding:5px 7px}
#missionBarBtn{min-height:40px;font-size:13px;padding:6px 10px}
@media (max-width:520px){#topbar .res:nth-child(7){display:none}.res{font-size:10.5px;padding:3px 6px;gap:2px}#logoBox img{width:28px;height:28px}.round-btn{width:32px;height:32px}}

/* v3.33 خلفيات كل الشاشات من نفس المدينة الجوية الليلية الذهبية */
.overlay{background-image:linear-gradient(180deg,rgba(3,2,6,.58),rgba(3,2,6,.72)),url(/img/map-v333-lo.webp?v=46)!important;background-size:cover!important;background-position:center!important}
.panel{background-image:linear-gradient(180deg,rgba(23,19,10,.84),rgba(10,9,6,.92) 55%,rgba(20,16,10,.95)),url(/img/map-v333-lo.webp?v=46)!important;background-size:cover,230% auto!important;background-position:center,var(--bgx,50%) var(--bgy,34%)!important}
#loginOverlay .panel{--bgx:50%;--bgy:30%}
#scenarioOverlay .panel{--bgx:50%;--bgy:42%}
#cineOverlay .panel{--bgx:18%;--bgy:91%}
#resultOverlay .panel{--bgx:50%;--bgy:42%}
#settingsPanel .panel{--bgx:80%;--bgy:65%}
#listOverlay .panel{--bgx:18%;--bgy:31%}
.cine-stage{background-image:linear-gradient(180deg,rgba(10,6,12,.20),rgba(8,5,10,.48)),url(/img/map-v333-lo.webp?v=46)!important;background-size:cover!important;background-position:50% 30%!important}
.b-label.locked{border-color:rgba(255,210,62,.95)!important;background:rgba(20,14,4,.88)!important}
#mapBackdrop{display:block!important;position:absolute;inset:0;background-image:linear-gradient(180deg,rgba(3,2,6,.45),rgba(3,2,6,.62)),url(/img/map-v333-lo.webp?v=46);background-size:cover;background-position:center;filter:saturate(1.05)}
.b-label{font-size:clamp(9px,2.45vw,11.5px)!important;padding:1px 6px!important}
.bubble{max-width:min(138px,38vw)!important;font-size:11.5px!important}
.quest-mark{width:30px!important;height:30px!important;font-size:19px!important}
.quest-finger{font-size:24px!important}
.locked-note{border:2px solid var(--y-gold);border-radius:16px;padding:14px;background:linear-gradient(180deg,#241c0e,#100d07);color:var(--y-cream);font-weight:900;line-height:1.8;text-align:center}

/* إصلاح صور الحوار: الصورة كاملة داخل إطارها، بلا قص ولا تغطية للنص */
.cine-stage{display:flex!important;flex-direction:column;overflow:hidden}
.cine-figure{position:relative;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;overflow:hidden;padding:8px 8px 0}
.cine-char,.dlg-hero.cine-char{position:relative!important;left:auto!important;right:auto!important;inset-inline-start:auto!important;bottom:auto!important;transform:none!important;flex:0 1 auto;width:auto!important;height:min(42dvh,340px)!important;max-width:72%!important;aspect-ratio:48/76;background-size:contain!important;background-repeat:no-repeat!important;background-position:center bottom!important;margin:0 auto}
.cine-choices{position:static!important;width:94%;margin:8px auto 4px;display:flex;flex-direction:column;gap:8px;z-index:2}
.cine-bar{position:relative!important;flex:none;z-index:3}
.dlg-hero{max-height:42dvh}
@media (max-height:620px){.cine-char,.dlg-hero.cine-char{height:min(36dvh,260px)!important}}

/* إصلاح لقطات محمد v3.35: شريط علوي لا يُقص، أزرار أصغر لا تغطي
   التسميات، وزوم أفقي أسفل اليسار بعيدًا عن أزرار الأسفل. */
#mapWorld{z-index:2}
#ambience,#vignette{z-index:1}
#zoomBtns{bottom:calc(env(safe-area-inset-bottom) + 8px);left:8px;display:flex;gap:4px}
#zoomBtns .round-btn{width:31px;height:31px;font-size:15px}
#sideBtns{top:64px;gap:4px}
.side-btn{width:44px;min-height:44px;padding:3px 1px;font-size:10px;border-radius:11px}
.side-btn i{font-size:15px}
.side-btn.gang-btn{width:44px;height:44px;min-height:44px}
.side-btn.gang-btn i{font-size:15px}
#bottomBtns{gap:4px}
.b-label{max-width:34vw;white-space:nowrap}
.pname{font-size:9.5px;padding:0 6px}
@media (max-width:520px){
 #topbar{gap:2px;padding:calc(env(safe-area-inset-top) + 4px) 4px 4px;overflow:hidden}
 #topSpacer{display:none}
 #logoBox{padding:2px;border-radius:9px}
 #logoBox img{width:25px;height:25px;border-radius:7px}
 #logoBox>div{display:none}
 .res{font-size:9.5px;padding:3px 4px;gap:1px}
 .res-lbl{display:none}
 #topbar .round-btn{width:27px;height:27px;font-size:13px}
 #sideBtns{top:58px}
}
/* v3.38: واجهة افتتاح معتمدة — انبثاق سريع 7.5 ثانية من السواد من غير أيقونة أولى */
#introOverlay{position:fixed;inset:0;z-index:300;background:#020204;display:flex;align-items:center;justify-content:center;opacity:1;transition:opacity .55s ease}
#introOverlay.done{opacity:0;pointer-events:none}
#introVideo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#020204;opacity:0;transition:opacity .45s ease}
#introOverlay.video-visible #introVideo{opacity:1}
#introPoster{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:radial-gradient(90% 70% at 50% 42%,#2a1c10,#020204 75%);color:#ffd968;font-weight:900;letter-spacing:4px;font-size:clamp(30px,9vw,54px);text-shadow:0 4px 24px #000}
#introPoster img{width:min(132px,34vw);height:auto;object-fit:contain;filter:drop-shadow(0 10px 28px rgba(0,0,0,.8))}
#introStatus{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + clamp(92px,13dvh,124px));width:min(340px,88vw);text-align:center;color:#ffe9a8;font-weight:850;font-size:clamp(13px,3.8vw,16px);text-shadow:0 2px 8px #000,0 0 14px rgba(0,0,0,.9);pointer-events:none}
#introFallback{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:radial-gradient(90% 70% at 50% 42%,#2a1c10,#020204 75%);color:#ffd968;font-weight:900;letter-spacing:4px;font-size:clamp(30px,9vw,54px);text-shadow:0 4px 24px #000}
#introOverlay.fallback #introFallback{display:flex}
#introOverlay.fallback #introVideo{display:none}
#introBarWrap{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 34px);width:min(300px,72vw);height:8px;border-radius:999px;background:rgba(255,255,255,.20);overflow:hidden;opacity:1;transition:opacity .4s}
#introBar{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#b8860b,#f5c542,#ffe9a8)}
#introOverlay.ready #introBarWrap{opacity:1}
#introStart{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 58px);min-height:52px;padding:12px 34px;border-radius:999px;border:2px solid #ffe9a8;cursor:pointer;font-weight:900;font-size:19px;color:#171106;background:linear-gradient(180deg,#ffe9a8,#f5c542 60%,#d9a521);box-shadow:0 8px 30px rgba(245,197,66,.55);opacity:0;pointer-events:none;transition:opacity .4s}
#introOverlay.ready #introStart{opacity:1;pointer-events:auto;animation:introPulse 1.1s ease-in-out infinite alternate}
@keyframes introPulse{from{transform:translateX(-50%) scale(1)}to{transform:translateX(-50%) scale(1.05)}}
#introSkip{position:absolute;top:calc(env(safe-area-inset-top) + 12px);inset-inline-end:calc(env(safe-area-inset-right) + 12px);min-height:44px;min-width:76px;padding:8px 16px;border-radius:999px;border:1px solid rgba(245,197,66,.7);background:rgba(10,6,10,.72);color:#ffe9a8;font-weight:800;font-size:13px;cursor:pointer}

/* تنسيق واجهة لعبة عالمية: مسافات آمنة، تسلسل بصري، تباين عالٍ، بلا قص */
#introOverlay{padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#introStart{min-height:56px;min-width:min(240px,72vw);font-size:clamp(17px,4.8vw,21px);letter-spacing:.2px;bottom:calc(env(safe-area-inset-bottom) + clamp(58px,9dvh,84px))}
#introBarWrap{bottom:calc(env(safe-area-inset-bottom) + clamp(34px,5.5dvh,52px));height:9px;box-shadow:0 2px 14px rgba(0,0,0,.65)}
#introBar{transition:width .18s linear}
#introStart:focus-visible,#introSkip:focus-visible{outline:3px solid #fff;outline-offset:3px}
#introLoading{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + clamp(58px,9dvh,84px));color:#ffe9a8;font-weight:800;font-size:clamp(13px,3.8vw,16px);text-shadow:0 2px 8px #000,0 0 14px rgba(0,0,0,.9);opacity:0;transition:opacity .4s;pointer-events:none;white-space:nowrap}
#introOverlay.loading #introLoading{opacity:1}
#introOverlay.ready #introLoading{opacity:0}
@media (min-aspect-ratio:3/4){#introVideo{object-fit:contain}}
@media (max-height:560px){#introStart{min-height:50px;bottom:calc(env(safe-area-inset-bottom) + 46px)}#introBarWrap{bottom:calc(env(safe-area-inset-bottom) + 24px)}#introLoading{bottom:calc(env(safe-area-inset-bottom) + 46px)}}
@media (prefers-reduced-motion:reduce){#introOverlay{transition:none}#introOverlay.ready #introStart{animation:none}#introBar{transition:none}}

#introMenu{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + clamp(54px,8dvh,76px));display:grid;gap:10px;justify-items:center;width:min(320px,86vw);opacity:0;pointer-events:none;transition:opacity .5s ease}
#introOverlay.ready #introMenu{opacity:1;pointer-events:auto}
#introMenu #introStart{position:static;transform:none;opacity:1;pointer-events:auto;width:100%}
#introOverlay.ready #introMenu #introStart{animation:introPulse2 1.1s ease-in-out infinite alternate}
@keyframes introPulse2{from{transform:scale(1)}to{transform:scale(1.04)}}
#introStart:active{transform:scale(.97)}
#introStart:disabled{filter:grayscale(.6);opacity:.65;animation:none}
.intro-sub{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;width:100%}
.intro-btn{flex:1 1 auto;min-height:48px;min-width:96px;padding:10px 14px;border-radius:999px;border:1px solid rgba(255,233,168,.85);background:rgba(12,8,10,.82);color:#ffe9a8;font-weight:800;font-size:15px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.55);text-shadow:0 1px 4px #000}
.intro-btn:active{transform:scale(.96)}
.intro-btn:focus-visible{outline:3px solid #fff;outline-offset:3px}
#introError{display:none;max-width:min(340px,88vw);text-align:center;color:#ffd7d7;background:rgba(60,8,14,.88);border:1px solid rgba(255,160,160,.7);border-radius:12px;padding:8px 12px;font-weight:700;font-size:14px;line-height:1.5}
#introOverlay.error #introError{display:block}
#introRetry{display:none}
#introOverlay.error #introRetry{display:block}
#introPct{color:#ffe9a8;font-weight:900;text-shadow:0 2px 8px #000}
@media (max-height:560px){#introMenu{bottom:calc(env(safe-area-inset-bottom) + 42px);gap:7px}.intro-btn{min-height:44px}}
@media (prefers-reduced-motion:reduce){#introMenu{transition:none}#introOverlay.ready #introMenu #introStart{animation:none}}
#introOverlay.error #introMenu{opacity:1;pointer-events:auto}
#introOverlay.error:not(.ready) #introStart,#introOverlay.error:not(.ready) #introContinue{opacity:.55;pointer-events:none;animation:none}

/* إصلاح هيبة/دخل/صور الشخصيات: الصورة مدمجة داخل كارتها أو إطار
   الحوار بخلفية الكارت المعتمدة فقط، بلا خريطة خلفها أو حولها داخل
   الكارت، وبلا قص أو تمديد أو تغطية للنص. صور الشخصيات 480×760
   أي نسبة 48/76، وكل إطار شخصية يستخدم النسبة نفسها مع contain. */
#buildingOverlay,#scenarioOverlay,#cineOverlay,#resultOverlay,
#listOverlay:has(.panel.dialogue-panel),#listOverlay:has(.panel.character-card-panel){
 background-image:linear-gradient(180deg,rgba(5,4,3,.88),rgba(5,4,3,.96))!important;
 background-color:#070604!important;
}
#buildingOverlay .panel,#scenarioOverlay .panel,#cineOverlay .panel,#resultOverlay .panel,
#listOverlay .panel.dialogue-panel,#listOverlay .panel.character-card-panel{
 background-image:linear-gradient(180deg,#1d180c,#0a0906 55%,#14100a)!important;
 background-color:#100d07!important;
}
.cine-stage{
 background-image:radial-gradient(120% 90% at 50% 0%,#3a2c10 0%,#17130a 55%,#0a0906 100%)!important;
 background-color:#100d07!important;
}
.char-card,.gang-member,.applicant-card{overflow:hidden!important}
.char-face,.char-card .cf,.dlg-hero,.cine-char,.gang-portrait,.dlg-avatar{
 box-sizing:border-box!important;
 background-repeat:no-repeat!important;
 background-position:center!important;
 background-color:#0d0d0f!important;
}
.char-face,.char-card .cf,.dlg-hero,.cine-char,.gang-portrait{
 aspect-ratio:48/76!important;
 background-size:contain!important;
}
.char-card .cf{width:100%!important;height:auto!important}
.gang-portrait{
 width:min(104px,30vw)!important;height:auto!important;
 border-radius:18px!important;
}
.dlg-avatar{width:48px!important;height:76px!important;aspect-ratio:48/76!important;background-size:contain!important;border-radius:12px!important}
.cine-char,.dlg-hero.cine-char{
 height:min(42dvh,340px)!important;width:auto!important;max-width:72%!important;
 margin:0 auto!important;flex:0 1 auto!important;
}
@media (max-height:620px){.cine-char,.dlg-hero.cine-char{height:min(36dvh,260px)!important}}
/* متقدمو التوظيف وأعضاء العصابة غير الفريدين يستخدمون Sprite وجوه
   1000×400 بخمس خلايا 200×400؛ نسبة 1/2 تعرض الخلية كاملة بلا قص
   ولا تمديد، ولا يتحول الـSprite كله لصورة مصغرة داخل الإطار. */
.applicant-card .char-face,.gang-portrait[style*="faces"]{
 aspect-ratio:1/2!important;
 background-size:500% auto!important;
 background-position:var(--face-x,50%) 0!important;
}
.applicant-card .char-face{width:min(112px,30vw)!important;height:auto!important;margin-inline:auto!important}
.gang-portrait[style*="faces"]{width:min(92px,28vw)!important}

/* تصميم الكروت المعتمد من محمد 2026-12-31: برواز وأزرار أصفر/ماجنتا/كحلي،
   صورة الشخص فوق بخلفية مافيا مناسبة لكل شخصية، بلا خلفية خريطة.
   الصور الأصلية كروت كاملة؛ الواجهة تعرض مشهدها العلوي فقط، والاسم
   والحوار والأزرار عناصر HTML حقيقية حتى لا يتكرر النص المرسوم. */
#buildingOverlay,#scenarioOverlay,#cineOverlay,#resultOverlay,
#listOverlay:has(.panel.dialogue-panel),#listOverlay:has(.panel.character-card-panel){
 background-image:radial-gradient(120% 80% at 50% 0%,rgba(255,0,170,.28),transparent 55%),linear-gradient(180deg,rgba(3,3,24,.94),rgba(2,2,16,.98))!important;
 background-color:#030318!important;
}
#buildingOverlay .panel,#scenarioOverlay .panel,#cineOverlay .panel,#resultOverlay .panel,
#listOverlay .panel.dialogue-panel,#listOverlay .panel.character-card-panel{
 background-image:linear-gradient(180deg,#070735,#03031d 58%,#090936)!important;
 background-color:#05052a!important;
 border:3px solid #ffd23e!important;border-radius:22px!important;
 box-shadow:0 0 0 2px #ff00aa,0 0 28px rgba(255,0,170,.55),inset 0 0 0 2px rgba(255,210,62,.45),0 18px 44px rgba(0,0,0,.8)!important;
 color:#fff8e1!important;
}
#buildingOverlay .panel-head,#scenarioOverlay .panel-head,#cineOverlay .panel-head,#resultOverlay .panel-head,
#listOverlay .panel.dialogue-panel .panel-head,#listOverlay .panel.character-card-panel .panel-head{
 background:linear-gradient(90deg,#03031d,#11115e 50%,#03031d)!important;
 border-bottom:2px solid #ffd23e!important;box-shadow:0 2px 0 #ff00aa!important;
}
#buildingOverlay .panel-head h3,#scenarioOverlay .panel-head h3,#cineOverlay .panel-head h3,#resultOverlay .panel-head h3,
#listOverlay .panel.dialogue-panel .panel-head h3,#listOverlay .panel.character-card-panel .panel-head h3{
 color:#ffd23e!important;text-shadow:0 2px 0 #7a4a00,0 0 16px rgba(255,0,170,.75)!important;
}
#buildingOverlay .close-x,#scenarioOverlay .close-x,#cineOverlay .close-x,#resultOverlay .close-x,
#listOverlay .panel.dialogue-panel .close-x,#listOverlay .panel.character-card-panel .close-x{
 background:radial-gradient(circle at 35% 30%,#25257d,#05052a 70%)!important;color:#fff!important;
 border:2px solid #ffd23e!important;border-radius:50%!important;box-shadow:0 0 0 2px #ff00aa,0 6px 16px rgba(0,0,0,.65)!important;
}
/* المشهد العلوي المعتمد: نسبة قص الصورة نفسها تقريبًا، بلا تمديد */
.char-card .cf,.gang-member .gang-portrait,.approved-char-face,.approved-dialogue-hero,
#cineOverlay .cine-char,#scenarioOverlay .char-face,#buildingOverlay #bFace{
 aspect-ratio:1.23/1!important;width:100%!important;height:auto!important;max-width:none!important;
 background-size:105.3% auto!important;background-position:50% 12.8%!important;
 background-repeat:no-repeat!important;background-color:#05051f!important;
 border:2px solid #ffd23e!important;box-shadow:inset 0 0 0 1px #ff00aa,0 8px 22px rgba(0,0,0,.65)!important;
}
.char-card,.gang-member{
 background:linear-gradient(180deg,#0a0a45,#03031d)!important;color:#fff8e1!important;
 border:2px solid #ffd23e!important;border-radius:16px!important;
 box-shadow:0 0 0 1px #ff00aa,0 10px 24px rgba(0,0,0,.65)!important;overflow:hidden!important;
}
.char-card span,.gang-member>b{
 display:block!important;margin:7px 6px 6px!important;padding:7px 4px!important;
 background:linear-gradient(180deg,#fff3a6,#ffd23e 55%,#f5b921)!important;color:#160b00!important;
 border:1.5px solid #fff3b0!important;border-radius:10px!important;font-weight:950!important;
 box-shadow:inset 0 2px 5px rgba(255,255,255,.8),0 4px 12px rgba(255,210,62,.35)!important;
}
.gang-member small,.gang-member .gang-pwr{color:#ffe9a8!important}
.gang-member .gang-portrait{border-radius:12px!important;margin:0!important;outline:none!important}
.approved-char-row,#scenarioOverlay .char-row,#buildingOverlay .char-row{
 display:grid!important;grid-template-columns:1fr!important;gap:0!important;
}
.approved-char-face,#scenarioOverlay .char-face,#buildingOverlay #bFace{border-radius:16px 16px 0 0!important}
.approved-char-row .char-say,#scenarioOverlay .char-say,#buildingOverlay .char-say{
 background:linear-gradient(180deg,#0a0a45,#03031d)!important;border:2px solid #ffd23e!important;border-top:0!important;
 border-radius:0 0 16px 16px!important;padding:12px!important;box-shadow:inset 0 0 0 1px #ff00aa!important;
}
.approved-char-row .char-name,#scenarioOverlay .char-name,#buildingOverlay .char-name{
 width:fit-content;max-width:92%;margin:-25px auto 10px!important;padding:8px 28px!important;position:relative;z-index:2;
 background:linear-gradient(180deg,#fff3a6,#ffd23e 55%,#f5b921)!important;color:#160b00!important;
 border:2px solid #fff3b0!important;border-radius:12px!important;text-align:center!important;font-weight:950!important;
 box-shadow:0 0 0 1px #ff00aa,0 8px 20px rgba(0,0,0,.55)!important;
}
.approved-char-row .char-name small{color:#4a2c00!important}
#listOverlay .panel.character-card-panel .info-line,#scenarioOverlay .info-line,#buildingOverlay .info-line{color:#ffe9a8!important}
#scenarioOverlay .speech,#buildingOverlay .speech{
 background:linear-gradient(180deg,#0d0d55,#05052a)!important;color:#fff!important;
 border:1.5px solid #ffd23e!important;box-shadow:inset 0 0 0 1px rgba(255,0,170,.65)!important;
}
/* الحوار: صورة فوق، لوحة اسم صفراء، نص كحلي، ثم اختيارات حقيقية */
.cine-stage.approved-dialogue-stage,#cineOverlay .cine-stage{
 display:flex!important;flex-direction:column!important;min-height:0!important;overflow:hidden!important;
 background:linear-gradient(180deg,#0a0a45,#03031d)!important;border:2px solid #ffd23e!important;border-radius:16px!important;
 box-shadow:inset 0 0 0 1px #ff00aa,0 10px 26px rgba(0,0,0,.65)!important;
}
.approved-dialogue-hero,#cineOverlay .cine-char{border:0!important;border-radius:0!important;box-shadow:none!important;margin:0!important;flex:none!important}
.dlg-scene-emoji{display:none!important}
.cine-bar{
 background:linear-gradient(180deg,#0d0d55,#05052a)!important;border-top:2px solid #ffd23e!important;
 box-shadow:inset 0 2px 0 #ff00aa!important;padding:12px!important;
}
.cine-bar .cine-name{
 width:fit-content;max-width:92%;margin:-25px auto 10px!important;padding:8px 28px!important;position:relative;z-index:2;
 background:linear-gradient(180deg,#fff3a6,#ffd23e 55%,#f5b921)!important;color:#160b00!important;
 border:2px solid #fff3b0!important;border-radius:12px!important;font-weight:950!important;
 box-shadow:0 0 0 1px #ff00aa,0 8px 20px rgba(0,0,0,.55)!important;
}
.cine-bar .cine-text{color:#fff!important;text-align:center!important;font-weight:850!important}
#listOverlay .panel.dialogue-panel .chat-msg.in,#scenarioOverlay .chat-msg.in,#cineOverlay .chat-msg.in{
 background:linear-gradient(180deg,#0d0d55,#05052a)!important;color:#fff!important;border:1.5px solid #ffd23e!important;
}
#listOverlay .panel.dialogue-panel .chat-msg.out,#scenarioOverlay .chat-msg.out,#cineOverlay .chat-msg.out{
 background:linear-gradient(180deg,#fff3a6,#ffd23e 60%,#f5b921)!important;color:#160b00!important;border:1.5px solid #fff3b0!important;
}
/* الأزرار بنفس طريقة النموذج المعتمد */
#listOverlay .panel.dialogue-panel .decision-btn,#listOverlay .panel.character-card-panel .decision-btn,
#scenarioOverlay .decision-btn,#cineOverlay .decision-btn{
 background:linear-gradient(180deg,#11115e,#05052a)!important;color:#fff!important;
 border:1.5px solid #ffd23e!important;border-radius:14px!important;min-height:52px!important;
 box-shadow:inset 0 0 0 1px rgba(255,0,170,.55),0 6px 16px rgba(0,0,0,.55)!important;
}
#listOverlay .panel.dialogue-panel .decision-btn small,#listOverlay .panel.character-card-panel .decision-btn small{color:#ffe9a8!important}
#listOverlay .panel.dialogue-panel .decision-btn .arr,#cineOverlay .decision-btn .arr{color:#ffd23e!important;font-size:24px!important}
#listOverlay .panel.dialogue-panel .ok-gold-btn,#listOverlay .panel.character-card-panel .gold-btn,
#scenarioOverlay .ok-gold-btn,#cineOverlay .ok-gold-btn,#resultOverlay .ok-gold-btn{
 background:linear-gradient(180deg,#fff3a6,#ffd23e 55%,#f5b921)!important;color:#160b00!important;
 border:2px solid #fff3b0!important;border-radius:14px!important;font-weight:950!important;
 box-shadow:inset 0 3px 8px rgba(255,255,255,.85),0 0 0 1px #ff00aa,0 10px 26px rgba(255,210,62,.4)!important;
}
#listOverlay .panel.character-card-panel .skill-tree,#listOverlay .panel.character-card-panel .skill-option,
#listOverlay .panel.character-card-panel .gang-stat{
 background:linear-gradient(180deg,#0d0d55,#05052a)!important;color:#fff8e1!important;
 border:1.5px solid #ffd23e!important;box-shadow:inset 0 0 0 1px rgba(255,0,170,.45)!important;
}
#listOverlay .panel.character-card-panel .skill-tree h4,#listOverlay .panel.character-card-panel .skill-option b{color:#ffd23e!important}
#listOverlay .panel.character-card-panel .skill-option small,#listOverlay .panel.character-card-panel .skill-tree .info-line{color:#ffe9a8!important}
@media (max-height:620px){
 .approved-dialogue-hero,#cineOverlay .cine-char{aspect-ratio:1.23/1!important}
 .cine-bar .cine-text{font-size:15px!important;line-height:1.55!important}
}


/* إصلاح لقطات محمد 2026-12-31: Hero نظيف بلا نص مرسوم + تباين كامل */
.char-card .cf,.gang-member .gang-portrait,.approved-char-face,.approved-dialogue-hero,
#cineOverlay .cine-char,#scenarioOverlay .char-face,#buildingOverlay #bFace{
 aspect-ratio:768/594!important;width:100%!important;height:auto!important;max-width:100%!important;max-height:46dvh!important;
 background-size:contain!important;background-position:center!important;background-repeat:no-repeat!important;background-color:#05051f!important;
}
.panel-scroll,#listBody{padding-top:10px!important;scroll-padding-top:10px!important}
#listOverlay .panel.dialogue-panel .info-line:first-child{margin-top:2px!important;padding-top:2px!important;line-height:1.75!important}
.applicant-card,.item-card,.skill-tree,.skill-option,.tier-card,.camp-line,.cine-paper{
 background:linear-gradient(180deg,#fffaf0,#fff6dd 60%,#f7e7bd)!important;color:#2a1c05!important;
}
.applicant-card .info-line,.item-card .info-line,.skill-tree .info-line,.skill-option .info-line,
.tier-card .info-line,.camp-line .info-line,.cine-paper .info-line{color:#3a2705!important}
.applicant-card .char-name,.item-card b,.skill-tree h4,.tier-card b,.camp-line b{color:#6b4700!important}
.applicant-card small,.item-card small,.skill-option small,.tier-card small,.camp-line small{color:#4a3608!important}
.applicant-card .speech,#buildingOverlay .speech,#scenarioOverlay .speech{
 background:linear-gradient(180deg,#fffaf0,#fff6dd 60%,#f7e7bd)!important;color:#2a1c05!important;
}
#buildingOverlay .applicant-card .info-line,#buildingOverlay .applicant-card .speech{color:#2a1c05!important}
#buildingOverlay>.panel>.panel-scroll>.info-line,#bApplicants>.info-line{color:#fff6dd!important}
button:not(:disabled){pointer-events:auto!important}

/* مراجعة شاملة 2026-12-31: سبب جذري واحد لكل الشاشات */
.ratio{direction:ltr!important;unicode-bidi:isolate!important;display:inline-block!important;white-space:nowrap}
.dlg-prestige{direction:rtl}
.dlg-bar{direction:ltr!important}
.dlg-bar i{margin-left:0!important;margin-right:auto!important}
.overlay .panel{display:flex!important;flex-direction:column!important;overflow:hidden!important;max-height:92dvh!important}
.panel-head{flex:none!important;position:relative!important;top:auto!important;z-index:5!important}
.panel-scroll,#listBody{flex:1 1 auto!important;min-height:0!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain!important;scroll-padding-top:12px!important;padding-top:10px!important}
.panel-actions{flex:none!important;position:relative!important;bottom:auto!important;z-index:5!important}
.inline-msg{position:relative;z-index:4;margin:0 0 10px;padding:9px 11px;border-radius:12px;background:linear-gradient(180deg,#102b16,#071a0d);border:1.5px solid #7ee2a0;color:#eaffef;font-weight:900;line-height:1.65;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.inline-msg.err{background:linear-gradient(180deg,#3a0d14,#1d0509);border-color:#ff9a9a;color:#ffe3e3}
#msg{z-index:40!important}
#moneyPopup{z-index:90!important}
.char-face,.char-card .cf,.gang-portrait,.approved-char-face,.approved-dialogue-hero,.dlg-hero,.dlg-avatar,.cine-char,#scenarioOverlay .char-face,#buildingOverlay #bFace{background-size:contain!important;background-position:center!important;background-repeat:no-repeat!important}
.applicant-card .char-face,.gang-portrait[style*="faces"]{background-size:500% auto!important;background-position:var(--face-x,50%) 0!important}
.item-card img,#logoBox img,#loginPanel img,.police-img,.vehicle-sprite img{object-fit:contain!important;object-position:center!important}
.item-card img{aspect-ratio:1/1!important;background:#05051f!important}
.speech,.info-line,.chat-msg,.decision-btn,.list-row,.unit-row,.mission-banner,.camp-line,.tier-card,.skill-option,.applicant-card,.item-card{overflow-wrap:break-word}
.applicant-card,.item-card,.skill-tree,.skill-option,.tier-card,.camp-line,.cine-paper{color:#2a1c05!important}
.applicant-card .info-line,.item-card .info-line,.skill-tree .info-line,.skill-option .info-line,.tier-card .info-line,.camp-line .info-line,.cine-paper .info-line{color:#3a2705!important}
.applicant-card small,.item-card small,.skill-option small,.tier-card small,.camp-line small{color:#4a3608!important}
button{min-height:44px}
button:focus-visible{outline:3px solid #fff!important;outline-offset:2px!important}
button:disabled{opacity:.62!important}
@media (max-width:380px){.overlay{padding:6px}.panel{width:96vw!important;padding:10px}.panel-head{margin:-10px -10px 6px}.decision-btn{min-height:52px}}
.dlg-hero.cine-char.approved-dialogue-hero,#cineOverlay .dlg-hero.cine-char{width:100%!important;height:auto!important;max-height:none!important;max-width:100%!important;aspect-ratio:768/594!important;flex:none!important}

/* إصلاح لقطات 18:42: تخطيط مدمج بلا قص أو تغطية أو فراغات */
.overlay{padding:6px!important}
.overlay .panel{max-height:calc(100dvh - 12px)!important}
.panel-head{position:relative!important;top:auto!important}
.panel-actions{position:static!important;bottom:auto!important}
#buildingOverlay .panel-actions{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important;margin-top:6px!important;padding:6px 0 0!important;background:transparent!important}
#buildingOverlay .panel-actions:has(#bTrain.hidden){grid-template-columns:repeat(2,minmax(0,1fr))!important}
#buildingOverlay .panel-actions button{min-height:52px!important;padding:6px 4px!important;font-size:13px!important;line-height:1.35!important;overflow-wrap:break-word}
.dlg-hero.cine-char.approved-dialogue-hero,#cineOverlay .dlg-hero.cine-char{height:min(26dvh,250px)!important;width:auto!important;max-width:100%!important;aspect-ratio:640/500!important;margin-inline:auto!important;background-size:contain!important;background-position:center!important}
#buildingOverlay #bFace,#scenarioOverlay .char-face,.approved-char-face{height:min(25dvh,230px)!important;width:auto!important;max-width:100%!important;aspect-ratio:640/500!important;margin-inline:auto!important;background-size:contain!important;background-position:center!important}
.char-card .cf,.gang-member .gang-portrait{aspect-ratio:640/500!important;background-size:contain!important;background-position:center!important}
.cine-bar{padding:10px!important}.cine-bar .cine-name{margin:-19px auto 7px!important;padding:6px 22px!important}
.cine-bar .cine-text{font-size:15.5px!important;line-height:1.55!important;min-height:0!important}
.chat-log:empty{display:none!important}.chat-log{min-height:0!important;margin-top:6px!important}
.dlg-choose{margin:7px 0 2px!important}
#listOverlay .panel.dialogue-panel .decision-btn,#scenarioOverlay .decision-btn,#cineOverlay .decision-btn{min-height:48px!important;padding:7px 10px!important}
.result-reply{padding:10px!important;line-height:1.55!important}
.result-grid{gap:6px!important;margin-top:8px!important}
.result-metric{padding:7px 5px!important;min-height:0!important}
.result-metric span{font-size:14px!important;line-height:1.35!important}
.result-metric b{font-size:22px!important;line-height:1.25!important}
.result-metric small{display:block!important;font-size:13px!important;line-height:1.45!important}
.result-note{margin:7px 2px 0!important;font-size:14px!important;line-height:1.5!important}
#resultOk{width:100%!important;min-height:56px!important;font-size:24px!important;margin:0!important}
.tier-card{padding:8px!important}.tier-card .tc-icon{font-size:24px!important;line-height:1.15!important}
.tier-card>b{font-size:15px!important;line-height:1.4!important;margin:2px 0 5px!important}
.tc-stats{display:grid;gap:3px;color:#3a2705!important;font-size:13.5px;font-weight:850;line-height:1.45}
.tc-stats span{display:flex;justify-content:space-between;gap:6px;border-bottom:1px solid rgba(122,82,0,.18);padding-bottom:2px}
.tc-stats bdi{font-weight:950;white-space:nowrap}
.tier-card label{display:block;margin-top:6px;font-weight:900;color:#3a2705!important}
.tier-card input{min-height:44px!important;margin-top:3px!important}
@media (max-height:700px){
 .dlg-hero.cine-char.approved-dialogue-hero,#cineOverlay .dlg-hero.cine-char{height:min(21dvh,190px)!important}
 #buildingOverlay #bFace,#scenarioOverlay .char-face,.approved-char-face{height:min(20dvh,180px)!important}
 .panel-head h3{font-size:16px!important}.close-x{width:42px!important;height:42px!important}
}

/* v3.39 نموذج «بعد انبثاق الرد» المعتمد من محمد:
   الاختيارات الثلاثة كاملة قبل الضغط، وبعد الضغط تختفي ويظهر رد
   الزعيم ورد الشخصية كاملين وزر موافق تحتهما في تدفق البطاقة.
   المربعات على قدر النص، والصورة كاملة contain بلا قص، ولا طبقة
   ثابتة أو زر يغطي الكلام. أزرار المهمات خارج هذا النطاق تمامًا. */
#listOverlay .panel.dialogue-panel,#scenarioOverlay .panel,#cineOverlay .panel.dialogue-panel{
 height:calc(100dvh - 12px)!important;max-height:calc(100dvh - 12px)!important;
 width:min(520px,100%)!important;padding:8px!important;
}
#listOverlay .panel.dialogue-panel .panel-head,#scenarioOverlay .panel-head,#cineOverlay .panel-head{
 margin:-8px -8px 4px!important;padding:7px 9px 6px!important;gap:8px!important;flex:none!important;
}
#listOverlay .panel.dialogue-panel .panel-head h3,#scenarioOverlay .panel-head h3,#cineOverlay .panel-head h3{
 font-size:17px!important;line-height:1.35!important;overflow-wrap:anywhere!important;
}
#listOverlay .panel.dialogue-panel .close-x,#scenarioOverlay .close-x,#cineOverlay .close-x{
 width:42px!important;height:42px!important;min-height:42px!important;flex:none!important;
}
#listOverlay .panel.dialogue-panel #listBody,#scenarioOverlay .panel-scroll,#cineOverlay .panel-scroll{
 flex:1 1 auto!important;min-height:0!important;overflow-y:auto!important;overflow-x:hidden!important;
 padding:2px 1px 4px!important;scroll-padding-bottom:8px!important;
}
#listOverlay .panel.dialogue-panel .info-line{font-size:13.5px!important;line-height:1.45!important;margin:0!important;padding:0!important;text-align:center!important}
#listOverlay .panel.dialogue-panel .dlg-prestige{gap:7px!important;margin:3px 0 5px!important;font-size:14px!important;line-height:1.3!important}
#listOverlay .panel.dialogue-panel .dlg-prestige .crown{font-size:21px!important;line-height:1!important}
#listOverlay .panel.dialogue-panel .dlg-bar{height:12px!important}
#listOverlay .panel.dialogue-panel .cine-stage.approved-dialogue-stage{border-radius:14px!important}
#listOverlay .panel.dialogue-panel .dlg-hero.cine-char.approved-dialogue-hero,
#cineOverlay .dlg-hero.cine-char,#scenarioOverlay .char-face{
 height:min(23dvh,205px)!important;width:auto!important;max-width:100%!important;
 aspect-ratio:640/500!important;margin-inline:auto!important;flex:none!important;
 background-size:contain!important;background-position:center!important;background-repeat:no-repeat!important;
}
#listOverlay .panel.dialogue-panel .cine-bar,#cineOverlay .cine-bar{padding:8px 10px 9px!important}
#listOverlay .panel.dialogue-panel .cine-bar .cine-name,#cineOverlay .cine-bar .cine-name{
 margin:-18px auto 5px!important;padding:5px 22px!important;font-size:16px!important;line-height:1.35!important;
}
#listOverlay .panel.dialogue-panel .cine-bar .cine-text,#cineOverlay .cine-bar .cine-text{
 font-size:15px!important;line-height:1.45!important;min-height:0!important;overflow-wrap:anywhere!important;
}
#listOverlay .panel.dialogue-panel .typing-dots{font-size:12.5px!important;line-height:1.35!important;margin-top:2px!important}
#listOverlay .panel.dialogue-panel .chat-log,#scenarioOverlay .chat-log,#cineOverlay .chat-log{
 display:grid!important;gap:6px!important;margin-top:6px!important;min-height:0!important;
}
#listOverlay .panel.dialogue-panel .chat-msg,#scenarioOverlay .chat-msg,#cineOverlay .chat-msg{
 width:100%!important;max-width:100%!important;min-height:0!important;height:auto!important;
 padding:8px 11px!important;border-radius:13px!important;font-size:15px!important;line-height:1.45!important;
 overflow-wrap:anywhere!important;box-shadow:0 4px 12px rgba(0,0,0,.38)!important;
}
#listOverlay .panel.dialogue-panel .dlg-choose{margin:6px 0 0!important;font-size:14px!important;line-height:1.35!important}
#listOverlay .panel.dialogue-panel #listActions,#scenarioOverlay #scChoices{
 position:static!important;inset:auto!important;flex:none!important;z-index:auto!important;
 display:flex!important;flex-direction:column!important;gap:6px!important;
 margin-top:6px!important;padding:0!important;background:transparent!important;
}
#listOverlay .panel.dialogue-panel #listActions:empty,#scenarioOverlay #scChoices:empty{display:none!important}
#listOverlay .panel.dialogue-panel #listActions .decision-btn,#scenarioOverlay #scChoices .decision-btn{
 width:100%!important;min-height:52px!important;height:auto!important;padding:6px 10px!important;
 border-radius:13px!important;font-size:15px!important;line-height:1.35!important;
}
#listOverlay .panel.dialogue-panel #listActions .decision-btn.wide-choice{
 display:flex!important;align-items:center!important;gap:9px!important;text-align:start!important;
}
#listOverlay .panel.dialogue-panel #listActions .decision-btn.wide-choice .ic{
 width:32px!important;height:32px!important;min-width:32px!important;font-size:16px!important;
}
#listOverlay .panel.dialogue-panel #listActions .decision-btn.wide-choice small{
 display:block!important;font-size:11.5px!important;line-height:1.25!important;margin-top:1px!important;
}
#listOverlay .panel.dialogue-panel #listActions .decision-btn.wide-choice .arr{font-size:21px!important;line-height:1!important}
#listOverlay .panel.dialogue-panel #listActions .ok-gold-btn,#scenarioOverlay #scChoices .ok-gold-btn,
#cineOverlay .cine-bar .ok-gold-btn{
 position:static!important;width:100%!important;min-height:58px!important;height:auto!important;
 margin:0!important;padding:8px 12px!important;border-radius:14px!important;
 font-size:24px!important;line-height:1.25!important;
}
#cineOverlay .cine-choices{width:100%!important;margin:6px 0 0!important;gap:6px!important}
#cineOverlay .cine-choices .decision-btn{width:100%!important;min-height:52px!important;padding:6px 10px!important;font-size:15px!important;line-height:1.35!important}
@media (max-height:720px){
 #listOverlay .panel.dialogue-panel .dlg-hero.cine-char.approved-dialogue-hero,
 #cineOverlay .dlg-hero.cine-char,#scenarioOverlay .char-face{height:min(19dvh,165px)!important}
 #listOverlay .panel.dialogue-panel .panel-head h3,#scenarioOverlay .panel-head h3,#cineOverlay .panel-head h3{font-size:15.5px!important}
 #listOverlay .panel.dialogue-panel .cine-bar .cine-text,#cineOverlay .cine-bar .cine-text{font-size:14.5px!important}
 #listOverlay .panel.dialogue-panel #listActions .decision-btn,#scenarioOverlay #scChoices .decision-btn{min-height:48px!important;font-size:14.5px!important}
 #listOverlay .panel.dialogue-panel #listActions .ok-gold-btn,#scenarioOverlay #scChoices .ok-gold-btn,
 #cineOverlay .cine-bar .ok-gold-btn{min-height:54px!important;font-size:22px!important}
}
@media (max-width:380px){
 #listOverlay .panel.dialogue-panel,#scenarioOverlay .panel,#cineOverlay .panel.dialogue-panel{padding:7px!important}
 #listOverlay .panel.dialogue-panel .panel-head,#scenarioOverlay .panel-head,#cineOverlay .panel-head{margin:-7px -7px 4px!important}
 #listOverlay .panel.dialogue-panel .chat-msg,#scenarioOverlay .chat-msg,#cineOverlay .chat-msg{font-size:14.5px!important;padding:7px 9px!important}
}
/* v3.40 صور المقتنيات: خانة 4:3 مالية بالكامل، الصورة 640×480 بنفس النسبة فلا قص ولا فراغات */
.item-card img{width:100%!important;height:auto!important;aspect-ratio:4/3!important;object-fit:cover!important;object-position:center!important;display:block!important;background:transparent!important}
</style>
</head>
<body>
<div id="stage">
  <div id="introOverlay" class="loading" role="dialog" aria-modal="true" aria-label="افتتاح DONDARO">
    <div id="introPoster" aria-hidden="true"><img src="/img/icon.webp?v=28" alt=""><span>DONDARO</span></div>
    <video id="introVideo" src="/video/intro-calm.mp4?v=338" preload="auto" playsinline webkit-playsinline muted></video>
    <div id="introFallback">DONDARO</div>
    <div id="introStatus" aria-live="polite">بنجهّز المشهد والخريطة والموسيقى…</div>
    <button id="introSkip" type="button" onclick="finishIntro()">تخطي ›</button>
    <div id="introLoading" aria-live="polite">جارٍ تجهيز عالم DONDARO <span id="introPct">0%</span></div>
    <div id="introBarWrap" role="progressbar" aria-label="تقدم التحميل" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="introBar"></div></div>
    <div id="introMenu">
      <div id="introError" role="alert"></div>
      <button id="introStart" type="button" disabled onclick="finishIntro()">اضغط للبدء</button>
      <div class="intro-sub">
        <button class="intro-btn" id="introContinue" type="button" disabled style="display:none" onclick="finishIntro()">استكمال</button>
        <button class="intro-btn" type="button" onclick="introOpenSettings()">⚙️ إعدادات</button>
        <button class="intro-btn" id="introSound" type="button" onclick="introToggleSound()">🔊 الصوت</button>
        <button class="intro-btn" id="introRetry" type="button" onclick="introRetry()">↻ إعادة المحاولة</button>
      </div>
    </div>
  </div>
  <div id="mapWrap">
    <div id="mapBackdrop"></div>
    <div id="mapWorld">
      <img id="mapImg" src="/img/map-v333-lo.webp?v=46" alt="خريطة قاعدة DONDARO" draggable="false"><div id="mapTiles"></div>
      <div id="mapCity"><div id="hotspots"></div>
      <div id="actors"></div><div id="envoyLayer"></div></div>
    </div>
    <canvas id="people3d" aria-hidden="true"></canvas><div id="peopleNames"></div><div id="ambience"></div><div id="vignette"></div>
  </div>
  <div id="zoomBtns">
    <button class="round-btn" type="button" title="تكبير الخريطة" aria-label="تكبير الخريطة" onclick="zoomStep(1)">＋</button>
    <button class="round-btn" type="button" title="تصغير الخريطة" aria-label="تصغير الخريطة" onclick="zoomStep(-1)">－</button>
    <button class="round-btn" type="button" title="إعادة ضبط الخريطة" aria-label="إعادة ضبط الخريطة" onclick="resetMap()">⌂</button>
  </div>
  <div id="rotateHint">📱 لف الموبايل بالطول عشان تلعب براحتك</div>

  <div id="topbar">
    <div id="logoBox"><img src="/img/icon.webp?v=28" alt="DONDARO"><div><b>DONDARO</b><small id="playerLine">Rise of the Don</small></div></div>
    <div class="res">💵 <span id="money">-</span></div>
    <div class="res" title="جواهر نادرة: تتكسب من الحوارات الصح والتحديات والمستويات">💎 <span id="gems">-</span></div>
    <div class="res">👑 <span id="prestige">-</span></div>
    <div class="res" title="قوة الزعيم">💪 <span class="res-lbl">القوة</span> <span id="power">-</span></div>
    <div class="res" title="حرارة الشرطة">🔥 <span class="res-lbl">حرارة الشرطة</span> <span id="heat">-</span></div>
    <div class="res">⭐ <span id="level">-</span></div>
    <div class="res" id="incomePill" title="الدخل المتراكم">💰 <span class="res-lbl">الدخل</span> <span id="income">0</span></div>
    <div id="topSpacer"></div>
    <button class="round-btn" type="button" title="البريد" onclick="openScenario()">✉️</button>
    <button class="round-btn" type="button" title="الإعدادات" onclick="openPanel('settingsPanel')">⚙️</button>
  </div>

  <div id="sideBtns">
    <button class="side-btn" type="button" onclick="openChapter()"><i>📜</i>المهام</button>
    <button class="side-btn gang-btn" type="button" onclick="openFamily(0)" aria-label="العصابة"><i>👥</i>العصابة</button>
    <button class="side-btn" type="button" onclick="openEvents()"><i>🎯</i>الأحداث</button>
    <button class="side-btn" type="button" onclick="openShop()"><i>🛒</i>المتجر</button>
    <button class="side-btn" type="button" onclick="openBoard()"><i>🏆</i>الصدارة</button>
  </div>
  <div id="bottomBtns">
    <button class="side-btn" type="button" onclick="closePanels()"><i>🗺️</i>الخريطة</button>
    <button class="side-btn" type="button" id="musicBtn" onclick="toggleMusic()"><i>🎵</i><span id="musicLbl">الموسيقى</span></button>
    <button class="side-btn" type="button" onclick="openChat()"><i>💬</i>الدردشة</button>
    <button class="side-btn" type="button" onclick="openPossessions()"><i>💎</i>مقتنياتي</button>
  </div>
  <div id="missionBar" class="hidden"><div class="mb-text" id="missionBarText"></div>
    <button class="gold-btn" type="button" id="missionBarBtn" onclick="goCurrentMission()">اذهب ‹</button></div>
  <p id="msg" aria-live="polite"></p>
  <div id="moneyPopup" role="alert" aria-live="assertive">
    <b>💵 الفلوس مش كفاية يا زعيم</b>
    <span id="moneyPopupText"></span>
    <div class="money-actions">
      <button class="gold-btn" type="button" onclick="hideMoneyPopup()">تمام</button>
      <button class="ghost-btn" type="button" onclick="shopFromPopup()">🛒 روح للمتجر</button>
    </div>
  </div>

  <!-- تسجيل الدخول -->
  <div class="overlay" id="loginOverlay">
    <div class="panel" id="loginPanel">
      <img src="/img/icon.webp?v=28" alt="الزعيم وفيفيان">
      <h2>DONDARO</h2>
      <p class="info-line">من الصفر لعرش الدون — ابدأ يا زعيم</p>
      <input id="name" placeholder="اسم الزعيم" maxlength="30" autocomplete="off">
      <label class="info-line" for="regLang">🌐 اللغة / Language</label>
      <select id="regLang"><option value="ar">العربية</option><option value="en">English</option></select>
      <button class="gold-btn" type="button" style="width:100%" onclick="register()">👑 ابدأ اللعب</button>
      <button class="ghost-btn" type="button" style="width:100%;margin-top:8px" onclick="googleLogin()">🔐 تسجيل الدخول بـGoogle</button>
    </div>
  </div>

  <!-- لوحة مبنى -->
  <div class="overlay" id="buildingOverlay">
    <div class="panel">
      <div class="panel-head"><h3 id="bTitle"></h3><button class="close-x" type="button" onclick="closePanels()">✕</button></div>
      <div class="panel-scroll">
      <div class="char-row">
        <div class="char-face" id="bFace"></div>
        <div class="char-say">
          <div class="char-name" id="bChar"></div>
          <div class="speech" id="bSpeech"></div>
          <div class="info-line" id="bInfo"></div>
        </div>
      </div>
      <div id="bChars"></div>
      <div id="bApplicants"></div>
      <div id="bTrainBox"><div id="unitRows"></div><div class="train-total" id="trainTotal"></div></div>
      </div>
      <div class="panel-actions">
        <button class="gold-btn" type="button" id="bUpgrade"></button>
        <button class="ghost-btn" type="button" id="bUpgradeGems"></button>
        <button class="gold-btn" type="button" id="bTrain"></button>
      </div>
    </div>
  </div>

  <!-- سيناريو / مهمة -->
  <div class="overlay" id="scenarioOverlay">
    <div class="panel" style="width:min(470px,92vw)">
      <div class="panel-head"><h3 id="scTitle">مهمة جديدة</h3><button class="close-x" type="button" aria-label="إغلاق الحوار" onclick="closeDialogue()">✕</button></div>
      <div class="panel-scroll">
      <div class="char-row">
        <div class="char-face" id="scFace"></div>
        <div class="char-say">
          <div class="char-name" id="scFrom"></div>
          <div class="speech" id="scText"></div>
          <div class="info-line">النتيجة مش باينة قبل القرار يا زعيم.. اختار واتحمل عواقب اختيارك.</div>
        </div>
      </div>
      <div class="chat-log" id="scenarioLog"></div>
      </div>
      <div class="panel-actions" id="scChoices"></div>
    </div>
  </div>

  <!-- لوحة عامة -->
  <div class="overlay" id="listOverlay">
    <div class="panel" style="width:min(460px,92vw)">
      <div class="panel-head"><h3 id="listTitle"></h3><button class="close-x" type="button" aria-label="إغلاق" onclick="closeDialogue()">✕</button></div>
      <div id="listBody"></div>
      <div class="panel-actions" id="listActions"></div>
    </div>
  </div>


  <!-- حوار سينمائي: شخصية واقفة بجسمها الكامل وشريط حوار تحت -->
  <div class="overlay" id="cineOverlay">
    <div class="panel dialogue-panel" id="cinePanel">
      <div class="panel-head"><h3 id="cineTitle">حوار</h3><button class="close-x" type="button" aria-label="إغلاق" onclick="closeCine()">✕</button></div>
      <div class="panel-scroll"><div class="cine-stage" id="cineStage"></div>
      <div class="chat-log" id="cineLog"></div></div>
    </div>
  </div>

  <!-- نتيجة القرار: شاشة عربية منفصلة تظهر فور إغلاق الحوار -->
  <div class="overlay" id="resultOverlay" role="dialog" aria-modal="true" aria-labelledby="resultTitle">
    <div class="panel" id="resultPanel">
      <div class="panel-head"><h3 id="resultTitle">👑 نتيجة القرار</h3><button class="close-x" type="button" onclick="closeResult()">✕</button></div>
      <div class="panel-scroll">
        <div class="result-reply" id="resultReply"></div>
        <div class="result-grid" id="resultGrid"></div>
        <p class="result-note" id="resultNote"></p>
      </div>
      <div class="panel-actions"><button class="ok-gold-btn" id="resultOk" type="button" onclick="closeResult()">موافق</button></div>
    </div>
  </div>

  <!-- إعدادات -->
  <div class="overlay" id="settingsPanel">
    <div class="panel" style="width:min(460px,92vw)">
      <div class="panel-head"><h3>⚙️ الإعدادات</h3><button class="close-x" type="button" onclick="closePanels()">✕</button></div>
      <div class="info-line" id="settingsInfo"></div>
      <div class="panel-actions">
        <button class="ghost-btn" type="button" id="settingsMusicBtn" onclick="toggleMusic()">🎵 تشغيل/كتم الموسيقى</button>
        <button class="ghost-btn" type="button" onclick="setLang('ar')">🌐 العربية</button>
        <button class="ghost-btn" type="button" onclick="setLang('en')">🌐 English</button>
        <button class="ghost-btn" type="button" id="googleLinkBtn" onclick="googleLink()">🔐 ربط حساب Google</button>
        <button class="ghost-btn" type="button" onclick="logout()">🚪 تسجيل خروج / زعيم جديد</button>
      </div>
    </div>
  </div>
</div>
<script type="importmap">
{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"}}
</script>
<script>
var CITY="فيرونا نوار"; /* مدينة واحدة فقط */
/* مواضع المباني على الخريطة المتصلة (٪) + مسؤول كل مبنى وحواره */
var SPOTS={
 palace:{x:33.5,y:25,w:32,h:11.5,lx:49.5,ly:27.6,label:"قصر الزعيم",face:[1,0],faceImg:"/img/hero-don-v342.webp?v=342",char:"الزعيم دون أدريان",
  say:["القصر ده قلب العيلة يا زعيم. الحراس بيقدموا على وظيفة هنا، وانت تقبل أو ترفض.",
       "القصر كبر وبقى يخوّف المنافسين. طلبات توظيف الحراس بتجيلك كل فترة.",
       "ده عرشك الحقيقي. اختار حراسك بنفسك من المتقدمين، ومفيش حد يقرب من السور."]},
 training:{x:7,y:37.8,w:23.5,h:9.7,lx:18.7,ly:40.2,label:"منزل العائلة",face:[1,0],faceImg:"/img/hero-don-v342.webp?v=342",char:"الزعيم دون أدريان",
  say:["منزل العائلة بيجمع الشخصيات الفريدة كلها يا زعيم، كروت بس ومفيش تجنيد هنا.",
       "دوس على صورة أي شخصية وافتح كارتها: مكافأة وترقية ومهمة خاصة وحوار.",
       "العيلة كلها تحت سقف واحد. التجنيد بأعداد للدراجين والمرتزقة بس."]},
 bikers:{x:33.5,y:6.8,w:32,h:7.2,lx:49.5,ly:9.2,label:"مركز الدراجين",face:[1,2],faceImg:"/img/hero-roco-v342.webp?v=342",char:"روكو — زعيم الدراجين",
  say:["الموتوسيكلات جاهزة والدراجين مستنيين إشارتك يا زعيم. نتحرك إمتى؟",
       "الدراجين بقوا أسطورة الشوارع. أي حد يشوفنا يوسّع الطريق.",
       "أسطول دراجين كامل تحت أمرك. المدينة كلها سامعة صوتنا."]},
 mercenaries:{x:68.5,y:6.8,w:23.5,h:7.2,lx:80.3,ly:9.2,label:"منطقة المرتزقة",face:[1,3],faceImg:"/img/hero-victor-v342.webp?v=342",char:"فيكتور الذئب — قائد المرتزقة",
  say:["المرتزقة ما يعرفوش غير الفلوس والتنفيذ يا زعيم. ادفع وننفذ.",
       "عقودنا زادت وسمعتنا سبقتنا. اختار العدد وسيب الباقي علينا.",
       "جيش خاص كامل في خدمتك. الأوامر بس يا زعيم."]},
 hospital:{x:33.5,y:15.5,w:32,h:8.3,lx:49.5,ly:17.9,label:"المستشفى",face:[1,4],faceImg:"/img/hero-sofia-v342.webp?v=342",char:"الدكتورة صوفيا",
  say:["المستشفى جاهزة تستقبل رجالتك يا زعيم، وأنا وكلارا شخصيات فريدة بكروتنا.",
       "طوّرنا الأقسام وبقى عندنا فريق إنقاذ سريع. رجالتك في أمان هنا.",
       "ده مستشفى ميداني متكامل. مهما حصل في الشارع، إحنا نرجّع رجالتك واقفين."]},
 garage:{x:7,y:48.8,w:23.5,h:10.2,lx:18.7,ly:51.2,label:"مرآب السيارات",face:[2,0],faceImg:"/img/hero-cairo-v342.webp?v=342",char:"كايرو — سائق الهروب",
  say:["العربيات متظبطة والمحركات سخنة يا زعيم. أنا سائق الهروب الوحيد، مفيش تجنيد سائقين.",
       "المرآب بقى ورشة وحوش. مفيش عربية شرطة تقدر تلحقنا.",
       "خرائط سرية لكل أزقة المدينة. اختفاء في ثواني يا زعيم."]},
 range:{x:68.5,y:85.5,w:23.5,h:10.2,lx:80.3,ly:87.9,label:"ميدان الرماية",face:[2,1],faceImg:"/img/hero-anastasia-v342.webp?v=342",char:"أناستازيا — مدربة القناصة",
  say:["القناصة بيقدموا على وظيفة هنا يا زعيم، وانت تقبل أو ترفض كل متقدم.",
       "ميدان الرماية اتوسع. المتقدم الجديد بييجي كل فترة، اختار الأقوى.",
       "فريق قناصة أسطوري بيتبنى باختيارك. أي هدف في المدينة تحت عينينا."]},
 tower:{x:68.5,y:60.3,w:23.5,h:10.7,lx:80.3,ly:62.7,label:"برج الاتصالات",face:[2,2],faceImg:"/img/hero-zero-v342.webp?v=342",char:"زيرو — الهاكر، برج الاتصالات",
  say:["أنا سامع كل حاجة في المدينة يا زعيم. مشغلو الاتصالات والهاكر بيقدموا على وظيفة هنا.",
       "البرج بقى أقوى والإشارة واصلة لكل حي. اقبل المتقدمين الأكفاء بس.",
       "إحنا عين المدينة اللي ما بتنامش. كل سر عندنا قبل ما يحصل."]},
 casino:{x:68.5,y:25,w:23.5,h:11.5,lx:80.3,ly:27.6,label:"الكازينو",face:[2,3],faceImg:"/img/hero-valeria-v342.webp?v=342",char:"فاليريا — مديرة الكازينو",
  say:["الكازينو بيكسب كل ليلة يا زعيم، والزباين بيحبوا المكان. الدخل بينضاف تلقائيًا لعداد الدخل.",
       "ليالي الكازينو بقت حديث المدينة. طوّر المكان والدخل هيتضاعف.",
       "ده قصر قمار يليق باسمك. الفلوس بتجري هنا زي النهر."]},
 bank:{x:33.5,y:37.8,w:32,h:9.7,lx:49.5,ly:40.2,label:"البنك",face:[2,4],faceImg:"/img/hero-marco-v342.webp?v=342",char:"ماركو — مدير البنك",
  say:["خزنة البنك في أمان يا زعيم، والدخل بينضاف تلقائيًا لعداد الدخل.",
       "البنك كبر وبقى واجهة محترمة لفلوس العيلة. محدش يسأل ومحدش يعرف.",
       "إمبراطورية مالية كاملة تحت إيدك. الأرقام بتتكلم لوحدها."]} ,
 port:{x:7,y:85.5,w:23.5,h:10.2,lx:18.7,ly:87.9,label:"الميناء",face:[1,0],faceImg:"/img/hero-fini-v342.webp?v=342",char:"فيني — مسؤول الميناء",
  say:["الميناء على البحر يا زعيم، وحراس الميناء بيقدموا على وظيفة هنا.",
       "حركة الميناء زادت. اقبل حراس أرصفة يقظين وطوّر الميناء والدخل هيعلى.",
       "ميناء كامل بأرصفة وسفن شحن. البحر بقى طريقنا السري للثروة."]},
 police:{x:7,y:72.3,w:23.5,h:11.7,lx:18.7,ly:74.7,label:"قسم الشرطة",face:[2,2],faceImg:"/img/hero-diego-v342.webp?v=342",char:"الضابط دييجو — قسم الشرطة",
  say:["أنا عيني على حرارة الشرطة يا زعيم. هدّي اللعب والحرارة تنزل.",
       "الحرارة عليت والقيادة مركزة معاك. هدّي اللعب واختفى كام يوم.",
       "المدينة هادية تحت عيني. كمّل شغلك من غير صوت، وأنا أغطي عليك."]},
 court:{x:68.5,y:37.8,w:23.5,h:9.7,lx:80.3,ly:40.2,label:"المحكمة",face:[2,2],faceImg:"/img/hero-volkov-v342.webp?v=342",char:"القاضي فولكوف — المحكمة",
  say:["ملفات رجالتك على مكتبي يا زعيم. العبها قانوني تكسب.",
       "قضية جديدة ضد العيلة. المحامي جاهز ولا نوصل لاتفاق بره القاعة؟",
       "أحكامي عادلة لمن يحترم المحكمة. هيبتك هنا تساوي ذهبًا."]},
 training_center:{x:7,y:6.8,w:23.5,h:7.2,lx:18.7,ly:9.2,label:"مركز التدريب",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 مركز التدريب",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 residence:{x:7,y:15.5,w:23.5,h:8.3,lx:18.7,ly:17.9,label:"المسكن",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 المسكن",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 heliport:{x:68.5,y:15.5,w:23.5,h:8.3,lx:80.3,ly:17.9,label:"مهبط الطائرات",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 مهبط الطائرات",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 market:{x:7,y:25,w:23.5,h:11.5,lx:18.7,ly:27.6,label:"السوق",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 السوق",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 workshop:{x:33.5,y:48.8,w:32,h:10.2,lx:49.5,ly:51.2,label:"ورشة السيارات",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 ورشة السيارات",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 fuel:{x:68.5,y:48.8,w:23.5,h:10.2,lx:80.3,ly:51.2,label:"محطة الوقود",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 محطة الوقود",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 safehouse:{x:7,y:60.3,w:23.5,h:10.7,lx:18.7,ly:62.7,label:"البيت الآمن",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 البيت الآمن",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 weapons:{x:33.5,y:60.3,w:32,h:10.7,lx:49.5,ly:62.7,label:"مخزن السلاح",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 مخزن السلاح",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 prison:{x:33.5,y:72.3,w:32,h:11.7,lx:49.5,ly:74.7,label:"السجن",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 السجن",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 power:{x:68.5,y:72.3,w:23.5,h:11.7,lx:80.3,ly:74.7,label:"محطة الكهرباء",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 محطة الكهرباء",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

 station:{x:33.5,y:85.5,w:32,h:10.2,lx:49.5,ly:87.9,label:"محطة القطار",face:[1,0],faceImg:"/img/icon.webp?v=28",char:"🔒 محطة القطار",
  say:["المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم.","المبنى ده مقفول بمستوى يا زعيم، ووظائفه هتتفعّل في تحديث قادم."]},

};
var tok=localStorage.getItem('dondaro_token');
var bubbleTurn=0;
var player=null,currentBuilding=null,currentQty=10;
function el(id){return document.getElementById(id)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(ch){
 return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]})}
var msgTimer=null;
/* v3.11: الحوار يفضل مفتوح بعد الرد، و✕ تنقل لنتيجة القرار ثم للشاشة اللي وراها */
var pendingResult=null,dialogueBusy=false,dialogueChosen=false;
/* v3.17 اختيار واحد بس: أول ضغطة تخفي كل أزرار القرارات فورًا وتمنع أي قرار تاني في نفس الحوار */
function lockDialogueChoices(actionsId){
 if(dialogueChosen)return false;
 dialogueChosen=true;
 var actions=el(actionsId);if(actions)actions.innerHTML='';
 document.querySelectorAll('.dlg-choose').forEach(function(n){n.style.display='none'});
 return true;
}
function resetDialogueChoice(){dialogueChosen=false}
dialogueReturn={type:'map'},resultReturn={type:'map'},charCardReturn={type:'map'};
function ratio(a,b){return '\u2066'+a+' / '+b+'\u2069'}
function resetPanelScroll(id){var o=el(id);if(!o)return;var box=o.querySelector('.panel-scroll,#listBody');if(box)box.scrollTop=0;var panel=o.querySelector('.panel');if(panel)panel.scrollTop=0}
function hideMsg(){var m=el('msg');if(m){m.classList.remove('show');m.textContent=''}document.querySelectorAll('.inline-msg').forEach(function(x){x.remove()});if(msgTimer){clearTimeout(msgTimer);msgTimer=null}}
function setMsg(t,err){if(dialogueBusy||pendingResult||(el('resultOverlay')&&el('resultOverlay').classList.contains('open'))){hideMsg();return}hideMsg();if(!t)return;var open=document.querySelector('.overlay.open:not(#loginOverlay)');var box=open?open.querySelector('.panel-scroll,#listBody'):null;if(box&&!keepListScroll){var d=document.createElement('div');d.className='inline-msg'+(err?' err':'');d.setAttribute('role','status');d.textContent=t;box.insertBefore(d,box.firstChild);if(!keepListScroll)box.scrollTop=0;msgTimer=setTimeout(hideMsg,5000);return}var m=el('msg');m.textContent=t;m.className=(err?'err ':'')+'show';msgTimer=setTimeout(hideMsg,5000)}
async function api(p,m,b){
 var r=await fetch(p,{method:m||'GET',headers:{'Content-Type':'application/json','Authorization':'Bearer '+(tok||'')},
  body:b?JSON.stringify(b):undefined});
 var j=await r.json().catch(function(){return {error:'رد غير مفهوم من السيرفر'}});
 if(!r.ok)throw j;
 return j;
}
function faceStyle(face){
 return '--face-x:'+(face[1]*25)+'%;background-image:url(/img/faces'+face[0]+'.webp);background-size:500% auto;background-repeat:no-repeat;background-position:'+(face[1]*25)+'% 0%';
}
function buildingById(id){
 for(var i=0;i<player.buildings.length;i++)if(player.buildings[i].id===id)return player.buildings[i];
 return null;
}
var BUILDING_POLYGONS={"training_center":{"polygon":[[9.4,4.2],[45.2,4.2],[46.2,4.9],[46.2,14.3],[45.2,15.0],[9.4,15.0],[8.4,14.3],[8.4,4.9]],"center":[27.5,10.0],"label":[27.5,8.5]},"bikers":{"polygon":[[47.5,4.2],[65.7,4.2],[66.4,4.9],[66.4,14.3],[65.7,15.0],[47.5,15.0],[46.8,14.3],[46.8,4.9]],"center":[56.4,9.5],"label":[56.4,8.4]},"mercenaries":{"polygon":[[68.8,4.2],[91.0,4.2],[91.8,5.0],[91.8,14.2],[91.0,15.0],[68.8,15.0],[68.0,14.2],[68.0,5.0]],"center":[80.0,9.6],"label":[80.0,8.2]},"residence":{"polygon":[[9.3,15.7],[45.3,15.7],[46.2,16.5],[46.2,24.3],[45.3,25.1],[9.3,25.1],[8.4,24.3],[8.4,16.5]],"center":[27.0,20.4],"label":[27.0,19.1]},"hospital":{"polygon":[[47.5,15.7],[65.7,15.7],[66.4,16.4],[66.4,24.4],[65.7,25.1],[47.5,25.1],[46.8,24.4],[46.8,16.4]],"center":[56.5,20.2],"label":[56.5,18.9]},"heliport":{"polygon":[[68.8,15.7],[91.0,15.7],[91.8,16.5],[91.8,24.3],[91.0,25.1],[68.8,25.1],[68.0,24.3],[68.0,16.5]],"center":[80.0,20.4],"label":[80.0,19.1]},"market":{"polygon":[[9.2,25.8],[31.0,25.8],[31.8,26.5],[31.8,36.5],[31.0,37.2],[9.2,37.2],[8.4,36.5],[8.4,26.5]],"center":[20.0,31.4],"label":[20.0,30.2]},"palace":{"polygon":[[33.3,25.8],[65.5,25.8],[66.4,26.6],[66.4,36.4],[65.5,37.2],[33.3,37.2],[32.4,36.4],[32.4,26.6]],"center":[49.5,31.0],"label":[49.5,29.3]},"casino":{"polygon":[[68.8,25.8],[91.0,25.8],[91.8,26.6],[91.8,36.4],[91.0,37.2],[68.8,37.2],[68.0,36.4],[68.0,26.6]],"center":[80.0,31.2],"label":[80.0,29.7]},"training":{"polygon":[[9.2,38.5],[31.0,38.5],[31.8,39.2],[31.8,48.5],[31.0,49.2],[9.2,49.2],[8.4,48.5],[8.4,39.2]],"center":[20.0,44.0],"label":[20.0,42.6]},"bank":{"polygon":[[33.3,38.5],[65.5,38.5],[66.4,39.2],[66.4,48.5],[65.5,49.2],[33.3,49.2],[32.4,48.5],[32.4,39.2]],"center":[49.5,44.0],"label":[49.5,42.4]},"court":{"polygon":[[68.8,38.5],[91.0,38.5],[91.8,39.2],[91.8,48.5],[91.0,49.2],[68.8,49.2],[68.0,48.5],[68.0,39.2]],"center":[80.0,44.0],"label":[80.0,42.5]},"garage":{"polygon":[[9.2,50.2],[31.0,50.2],[31.8,51.0],[31.8,60.6],[31.0,61.4],[9.2,61.4],[8.4,60.6],[8.4,51.0]],"center":[20.0,55.8],"label":[20.0,54.1]},"workshop":{"polygon":[[33.3,50.2],[65.5,50.2],[66.4,51.0],[66.4,60.6],[65.5,61.4],[33.3,61.4],[32.4,60.6],[32.4,51.0]],"center":[49.5,55.7],"label":[49.5,54.0]},"fuel":{"polygon":[[68.8,50.2],[91.0,50.2],[91.8,51.0],[91.8,60.6],[91.0,61.4],[68.8,61.4],[68.0,60.6],[68.0,51.0]],"center":[80.0,55.8],"label":[80.0,54.1]},"safehouse":{"polygon":[[9.2,62.2],[31.0,62.2],[31.8,63.0],[31.8,72.4],[31.0,73.2],[9.2,73.2],[8.4,72.4],[8.4,63.0]],"center":[20.0,67.7],"label":[20.0,66.2]},"weapons":{"polygon":[[33.3,62.2],[65.5,62.2],[66.4,63.0],[66.4,72.4],[65.5,73.2],[33.3,73.2],[32.4,72.4],[32.4,63.0]],"center":[49.5,67.7],"label":[49.5,66.1]},"tower":{"polygon":[[68.8,62.2],[91.0,62.2],[91.8,63.0],[91.8,72.4],[91.0,73.2],[68.8,73.2],[68.0,72.4],[68.0,63.0]],"center":[80.0,67.7],"label":[80.0,66.1]},"police":{"polygon":[[9.2,74.2],[31.0,74.2],[31.8,75.0],[31.8,85.4],[31.0,86.2],[9.2,86.2],[8.4,85.4],[8.4,75.0]],"center":[20.0,80.2],"label":[20.0,78.8]},"prison":{"polygon":[[33.3,74.2],[65.5,74.2],[66.4,75.0],[66.4,85.4],[65.5,86.2],[33.3,86.2],[32.4,85.4],[32.4,75.0]],"center":[49.5,80.2],"label":[49.5,78.8]},"power":{"polygon":[[68.8,74.2],[91.0,74.2],[91.8,75.0],[91.8,85.4],[91.0,86.2],[68.8,86.2],[68.0,85.4],[68.0,75.0]],"center":[80.0,80.2],"label":[80.0,78.8]},"port":{"polygon":[[9.2,87.2],[31.0,87.2],[31.8,88.0],[31.8,97.2],[31.0,98.0],[9.2,98.0],[8.4,97.2],[8.4,88.0]],"center":[20.0,92.5],"label":[20.0,91.0]},"station":{"polygon":[[33.3,87.2],[65.5,87.2],[66.4,88.0],[66.4,97.2],[65.5,98.0],[33.3,98.0],[32.4,97.2],[32.4,88.0]],"center":[49.5,92.4],"label":[49.5,90.9]},"range":{"polygon":[[68.8,87.2],[91.0,87.2],[91.8,88.0],[91.8,97.2],[91.0,98.0],[68.8,98.0],[68.0,97.2],[68.0,88.0]],"center":[80.0,92.5],"label":[80.0,91.0]}};
var hotspotSig='';
function renderHotspots(){
 var cur=player.chapter&&player.chapter.missions?player.chapter.missions.find(function(m){return m.id===player.chapter.current}):null;
 var sig=player.level+'|'+player.buildings.map(function(b){return b.id+b.level+(b.locked?'L':'O')+(b.state_status||'')+(b.display_level||b.level)}).join(',')+'|'+(cur?cur.id+cur.done+cur.claimed:'');
 if(sig===hotspotSig)return;
 hotspotSig=sig;
 var html='';
 player.buildings.forEach(function(b){
  var s=SPOTS[b.id];if(!s)return;
  var pg=BUILDING_POLYGONS[b.id],xs=pg?pg.polygon.map(function(q){return q[0]}):[s.x,s.x+s.w],ys=pg?pg.polygon.map(function(q){return q[1]}):[s.y,s.y+s.h];
  var bx=Math.min.apply(null,xs),by=Math.min.apply(null,ys),bw=Math.max.apply(null,xs)-bx,bh=Math.max.apply(null,ys)-by;
  var clip=pg?'clip-path:polygon('+pg.polygon.map(function(q){return ((q[0]-bx)/bw*100)+'% '+((q[1]-by)/bh*100)+'%'}).join(',')+');':'';
  html+='<button type="button" class="hotspot" data-building="'+b.id+'" aria-label="'+esc(b.name)+'"'
   +' style="left:'+bx+'%;top:'+by+'%;width:'+bw+'%;height:'+bh+'%;'+clip+'"></button>'
   +'<div class="b-label'+(b.locked?' locked':'')+'" style="left:'+(pg?pg.label[0]:s.lx)+'%;top:'+(pg?pg.label[1]:s.ly)+'%">'+esc(s.label||b.name)+'<small>'+(b.locked?'🔒'+(b.unlock_level||b.locked_until):'★'+(b.display_level||b.level))+'</small></div>'
   +(cur&&cur.building===b.id&&b.mission_ready&&cur.dest!=='shop'&&!cur.claimed?'<div class="quest-mark" style="left:'+s.lx+'%;top:'+(s.ly+2.4)+'%">!</div>'
     +(!localStorage.getItem('dondaro_finger_seen')?'<div class="quest-finger" style="left:'+s.lx+'%;top:'+(s.ly+4.4)+'%">👆</div>':''):'');
 });
 el('hotspots').innerHTML=html;
}
/* عدّاد الدخل: فوق الشاشة الرئيسية بس، بيزيد كل شوية مع تراكم الدخل،
   ومش موجود في أي شاشة تانية (يختفي أول ما أي لوحة تفتح). */
var incomeBase=0,incomeRate=0,incomeCap=0,incomeAt=0;
/* أرقام الشريط العلوي مختصرة حتى لا يُقص الشريط على الموبايل،
   والقيمة الكاملة في title. */
function compactNum(n){
 n=Math.floor(Number(n)||0);
 if(Math.abs(n)>=1000000)return (n/1000000).toFixed(n%1000000?1:0).replace(/\.0$/,'')+'M';
 if(Math.abs(n)>=10000)return Math.round(n/1000)+'K';
 return n.toLocaleString('en-US');
}
function currentIncomePending(){
 if(!player)return 0;
 return Math.floor(Math.min(incomeCap,incomeBase+((Date.now()-incomeAt)/1000)*(incomeRate/3600)));
}
function renderIncome(){
 if(!player)return;
 var pending=currentIncomePending();
 el('income').textContent=compactNum(pending);
 el('incomePill').title='الدخل المتراكم: '+pending.toLocaleString('en-US')+' — بينضاف لفلوسك تلقائيًا من غير جمع يدوي';
}
setInterval(function(){
 if(document.hidden||document.querySelector('.overlay.open'))return;
 renderIncome();
},1000);
function show(p){
 player=p;
 incomeBase=p.income_pending||0;incomeRate=p.income_per_hour||0;
 incomeCap=p.income_cap||0;incomeAt=Date.now();renderIncome();
 if(p.lang&&p.lang!==LANG)applyLang(p.lang,false);
 el('loginOverlay').classList.remove('open');
 el('playerLine').textContent='الزعيم '+p.name+' — '+p.city;
 el('money').textContent=compactNum(p.money);el('money').parentElement.title='الفلوس: '+p.money.toLocaleString('en-US');
 el('gems').textContent=compactNum(p.gems==null?0:p.gems);
 el('prestige').innerHTML=ratio(p.prestige,100);el('power').innerHTML=ratio(p.power==null?10:p.power,100);updateChallengeBubble();
 el('heat').textContent=p.heat;
 el('level').innerHTML=ratio(p.level,p.max_level);
 el('settingsInfo').innerHTML='الزعيم <b>'+esc(p.name)+'</b> — '+esc(p.city)+'<br>مستوى '+p.level+' من '+p.max_level
  +' • ⭐ خبرة '+(p.xp_next?ratio(p.xp||0,p.xp_next):(p.xp||0)+' (أعلى مستوى)')+' • 👑 هيبة '+ratio(p.prestige,100)+' • 💪 قوة '+ratio(p.power==null?10:p.power,100)+'<br>التحالفات '+(p.alliances_unlocked?'مفتوحة':'مقفولة لحد مستوى 35')+'<br>تقدم السيناريوهات محفوظ على السيرفر.'+(p.google_linked?'<br>🔐 Google مربوط: '+esc(p.google_email||''):'<br>🔐 Google غير مربوط بعد');
 var glb=el('googleLinkBtn');if(glb)glb.textContent=p.google_linked?'🔓 إلغاء ربط Google':'🔐 ربط حساب Google';
 renderHotspots();updateBubble();renderMissionBar();syncPaused();startPatrols();startMusic(true);
 if(currentBuilding&&el('buildingOverlay').classList.contains('open'))fillBuilding(currentBuilding);
}
async function register(){
 if(!el('name').value.trim()){setMsg('اكتب اسم الزعيم الأول يا بطل',true);el('name').focus();return}
 startMusic(true);sfx('click');
 try{
  var j=await api('/api/register','POST',{name:el('name').value,lang:el('regLang').value});
  applyLang(el('regLang').value,false);
  tok=j.token;localStorage.setItem('dondaro_token',tok);
  show(j.player);setMsg('أهلًا بيك يا زعيم، المدينة بقت بتاعتك 👑');
 }catch(e){sfx('error');alert(e.error||'حصلت مشكلة في التسجيل')}
}
var busy=false,lastActError='';
async function act(p,b,sound){
 if(busy){lastActError='استنى لحظة يا زعيم، القرار اللي قبله لسه بيتنفذ';setMsg(lastActError,true);return null}
 busy=true;lastActError='';
 try{
  var j=await api(p,'POST',b);
  sfx(sound||'click');show(j.player);setMsg(j.message||'تمام يا زعيم');
  return j;
 }catch(e){lastActError=(e&&e.error)||'حصلت مشكلة في الاتصال، جرّب تاني';sfx('error');if(e&&(e.code==='insufficient_money'||e.need))showMoneyPopup(e.need,e.error);setMsg(lastActError,true);return null}
 finally{busy=false}
}
/* تمرير داخلي ناعم داخل اللوحة فقط عند الحاجة، من غير قفزة بالشاشة كلها */
function scrollLogInside(log){
 if(!log)return;
 var box=log.closest? (log.closest('.panel-scroll')||log.closest('#listBody')) : null;
 if(!box)return;
 /* بعد انبثاق الرد يتغير ارتفاع منطقة الأزرار؛ ننتظر اكتمال التخطيط
    ثم ننزل لآخر رد كامل بدل بقائه مقصوصًا عند حافة التمرير. */
 requestAnimationFrame(function(){requestAnimationFrame(function(){
  if(box.scrollHeight>box.clientHeight+4)box.scrollTo({top:box.scrollHeight,behavior:'smooth'});
 })});
}
/* نتيجة موحدة لكل حوار: تظهر دائمًا حتى لو كل التأثيرات صفر،
   وبالمؤشرات الخمسة كلها وقيم الزعيم الحالية بعد الحفظ. */
function prestigeEffectView(e){
 e=e||{};
 var earned=(e.prestige_earned!=null?Number(e.prestige_earned):Number(e.prestige||0));
 var note='';
 if(e.prestige_capped)note='عند الحد الأقصى 100 — الزيادة محسوبة ومسقوفة';
 else if(e.prestige_floored)note='عند الحد الأدنى 10 — النزول محسوب ومسقوف';
 else if(e.prestige_before!=null&&e.prestige_after!=null)note='من '+e.prestige_before+' إلى '+e.prestige_after+' / 100';
 return {value:earned,note:note};
}
function appendResult(logId,effects,message){
 var log=el(logId);if(!log)return;
 var e=effects||{};
 function part(label,v,money){
  v=Number(v||0);
  return label+' '+(v>0?'+':'')+(money?v.toLocaleString('en-US'):v);
 }
 var pv=prestigeEffectView(e);
 var res=document.createElement('div');
 res.className='crown-result '+((pv.value<0||(e.power||0)<0)?'shake':'glow');
 res.setAttribute('role','status');
 res.innerHTML='👑 النتيجة: '+esc([part('هيبة',pv.value),part('قوة',e.power),part('دخل',e.money,true),part('حرارة الشرطة',e.heat),part('ولاء العيلة',e.loyalty)].join(' • '))
  +'<small>'+esc(message||'اتحفظ القرار يا زعيم')+(pv.note?'<br>'+esc(pv.note):'')+'<br>هيبتك دلوقتي '+ratio(player?player.prestige:0,100)+' • قوتك '+ratio(player&&player.power!=null?player.power:10,100)+' • فلوسك '+(player?player.money.toLocaleString('en-US'):0)+' 💵 • حرارة الشرطة '+(player?player.heat:0)+' • ولاء العيلة '+(player?player.loyalty:0)+'</small>';
 log.appendChild(res);scrollLogInside(log);
}
function appendDialogueError(logId){
 appendReply(logId,'النتيجة','⚠️ '+(lastActError||'القرار ما اتنفذش، جرّب تاني يا زعيم'));
}

/* v3.9: شاشة نتيجة القرار لا تختفي تلقائيًا أبدًا؛ اللاعب يقفلها بنفسه بـ ✕ */
function clearResultTimer(){}
function returnFromResult(){
 var r=resultReturn||{type:'map'};resultReturn={type:'map'};
 if(r.type==='building'&&r.id&&buildingById(r.id)){openBuilding(r.id);return}
 if(r.type==='events'){openEvents();return}
 if(r.type==='chapter'){openChapter();return}
 syncPaused();
}
function closeResult(){el('resultOverlay').classList.remove('open');sfx('click');returnFromResult()}
function captureDialogueReturn(fallback){
 if(el('buildingOverlay')&&el('buildingOverlay').classList.contains('open')&&currentBuilding)return {type:'building',id:currentBuilding};
 if(el('listOverlay')&&el('listOverlay').classList.contains('open')&&(el('listTitle').textContent||'').indexOf('الأحداث')>=0)return {type:'events'};
 return fallback||{type:'map'};
}
function queueResult(logId,actionsId,from,reply,effects,message){
 pendingResult={from:from,reply:reply,effects:effects,message:message,returnTo:dialogueReturn||{type:'map'}};
 var actions=el(actionsId);
 if(actions)actions.innerHTML='<button class="ok-gold-btn" type="button" onclick="closeDialogue()">موافق</button>';
 /* زر موافق يدخل التخطيط أولًا، ثم ينبثق رد الشخصية وينزل التمرير
    لآخره؛ فلا يغطي الزر الرد ولا يبقى الرد مقصوصًا تحته. */
 appendReply(logId,from||'الرد',reply||message||'اتحفظ القرار يا زعيم');
 hideMsg();syncPaused();
}
function closeDialogue(){
 if(dialogueBusy)return;
 if(pendingResult){
  var p=pendingResult;pendingResult=null;
  showResultScreen(p.from,p.reply,p.effects,p.message,p.returnTo);
  return;
 }
 closePanels();
}
function showResultScreen(from,reply,effects,message,returnTo){
 resultReturn=returnTo||{type:'map'};
 el('resultOk').textContent='موافق';el('resultOk').setAttribute('aria-label',resultReturn.type==='building'?'موافق، ارجع للمبنى':resultReturn.type==='events'?'موافق، ارجع للأحداث':resultReturn.type==='chapter'?'موافق، ارجع للمهام':'موافق، ارجع للخريطة');
 var e=effects||{};
 function signed(v,money){v=Number(v||0);return (v>0?'+':'')+(money?v.toLocaleString('en-US'):v)}
 var pv=prestigeEffectView(e);
 var metrics=[
  ['👑 الهيبة',signed(pv.value),(pv.note?pv.note+' • ':'')+'دلوقتي '+ratio(player.prestige,100)],
  ['💵 الدخل',signed(e.money,true),'فلوسك '+player.money.toLocaleString('en-US')],
  ['🔥 حرارة الشرطة',signed(e.heat),'دلوقتي '+player.heat],
  ['❤️ الولاء',signed(e.loyalty),'دلوقتي '+ratio(player.loyalty,100)],
  ['💪 القوة',signed(e.power),'دلوقتي '+ratio(player.power==null?10:player.power,100)],
  ['💎 الجواهر',signed(e.gems),'رصيدك '+(player.gems==null?0:player.gems)+' جوهرة']
 ];
 el('resultReply').innerHTML='<b>'+esc(from||'النتيجة')+'</b>'+esc(reply||message||'اتحفظ القرار يا زعيم');
 el('resultGrid').innerHTML=metrics.map(function(m){
  return '<div class="result-metric"><span>'+m[0]+'</span><b>'+esc(m[1])+'</b><small>'+esc(m[2])+'</small></div>';
 }).join('');
 el('resultNote').textContent=message||'اتحفظ القرار يا زعيم';
 closePanelsSilent();hideMsg();
 el('resultOverlay').classList.add('open');resetPanelScroll('resultOverlay');syncPaused();sfx('collect');
}

/* رسالة نقص الفلوس داخل نفس الشاشة لمدة 3 ثوانٍ بالظبط ثم تختفي */
var moneyPopupTimer=null,lastCharCard=null;
function showMoneyPopup(need,text){
 var pop=el('moneyPopup');if(!pop)return;
 var have=player?player.money+currentIncomePending():0;
 el('moneyPopupText').textContent=(text||'الفلوس مش كفاية')+(need?' — محتاج '+Number(need).toLocaleString('en-US')+' 💵 ومعاك '+have.toLocaleString('en-US')+' 💵 شامل الدخل التلقائي':'');
 pop.classList.add('show');sfx('error');
 if(moneyPopupTimer)clearTimeout(moneyPopupTimer);
 moneyPopupTimer=setTimeout(hideMoneyPopup,3000);
}
function hideMoneyPopup(){
 var pop=el('moneyPopup');if(pop)pop.classList.remove('show');
 if(moneyPopupTimer){clearTimeout(moneyPopupTimer);moneyPopupTimer=null}
}
function moneyCheck(cost,label){
 // الدخل المتراكم جزء من المتاح؛ السيرفر يسوّيه تلقائيًا قبل الخصم.
 if(player&&player.money+currentIncomePending()<cost){showMoneyPopup(cost,'الفلوس مش كفاية لـ'+label);return false}
 return true;
}
function shopFromPopup(){hideMoneyPopup();openShop()}
async function upgradeBuildingGems(id){
 var b=buildingById(id);if(!b||!b.development_eligible)return;
 var cost=(b.level||1)*3;
 if(player&&(player.gems||0)<cost){showMoneyPopup(0,'الجواهر مش كفاية لتسريع التطوير — محتاج '+cost+' 💎 ومعاك '+(player.gems||0));return}
 var j=await act('/api/upgrade',{building:id,pay:'gems'},'upgrade');
 if(j)fillBuilding(id);
}
async function upgradeBuilding(id){
 var b=buildingById(id);if(!b||!b.development_eligible)return;
 if(!moneyCheck(b.upgrade_cost,'تطوير '+b.name))return;
 var j=await act('/api/upgrade',{building:id},'upgrade');
 if(j)fillBuilding(id);
}
/* الدخل بينضاف تلقائيًا: مزامنة صامتة كل دقيقة تضيف دخل المباني
   لفلوس الزعيم، وعداد الدخل فوق الشاشة الرئيسية بس وبيزيد كل ثانية. */
async function autoIncome(){
 if(busy||!player||document.hidden)return;
 try{var j=await api('/api/collect','POST',{});show(j.player)}catch(e){}
}
setInterval(autoIncome,60000);
document.addEventListener('visibilitychange',function(){if(!document.hidden)autoIncome()});
function syncPaused(){
 var open=document.querySelector('.overlay.open');
 document.body.classList.toggle('paused',!!open||document.hidden);
 document.body.classList.toggle('panel-open',!!open);
}
function closePanels(){
  document.querySelectorAll('.overlay').forEach(function(o){if(o.id!=='loginOverlay')o.classList.remove('open')});
 syncPaused();sfx('click');
}
function openPanel(id){closePanelsSilent();el(id).classList.add('open');resetPanelScroll(id);syncPaused();sfx('click')}
function closePanelsSilent(){
 document.querySelectorAll('.overlay').forEach(function(o){if(o.id!=='loginOverlay')o.classList.remove('open')});
}
function openBuilding(id){
 if(!player)return;
 localStorage.setItem('dondaro_finger_seen','1');flyToBuilding(id,2.0);
  currentBuilding=id;currentQty=10;
 fillBuilding(id);
 closePanelsSilent();el('buildingOverlay').classList.add('open');resetPanelScroll('buildingOverlay');syncPaused();sfx('click');
}
function fillBuilding(id){
 var b=buildingById(id),s=SPOTS[id];if(!b||!s)return;
 var bp=document.querySelector('#buildingOverlay .panel');if(bp){bp.style.setProperty('--bgx',s.lx+'%');bp.style.setProperty('--bgy',s.ly+'%')}
 var buildingName=s.label||b.name;
 var cleanChar=String(s.char||buildingName).replace(/^🔒\s*/,'');
 el('bTitle').textContent=buildingName+(b.locked?' — 🔒 يفتح عند مستوى '+(b.unlock_level||b.locked_until):' — مستوى '+(b.display_level||b.level));
 el('bFace').setAttribute('style',s.faceImg?('background-image:url('+s.faceImg+');background-size:contain;background-repeat:no-repeat;background-position:center;background-color:#05051f'):faceStyle(s.face));
 if(b.locked){
  el('bChar').textContent='🔒 '+buildingName;
  el('bSpeech').textContent=b.state_status==='locked_unimplemented'
   ?'وصلت مستوى فتح المبنى يا زعيم، لكن وظيفته لسه غير منفذة، فهو مقفول فعليًا. مهام تطويره تبدأ أول ما تتنفذ وظيفته ويتفتح رسميًا.'
   :'المبنى مقفول يا زعيم ويفتح عند مستوى '+(b.unlock_level||b.locked_until)+'، وانت مستوى '+player.level+'. مهام تطويره تبدأ بعد بلوغ المستوى وتنفيذ وظيفته وتفعيل تطويره وفتحه فعليًا.';
  el('bInfo').innerHTML='🔒 <b>'+esc(b.state_reason||'المبنى مقفول')+'</b><br>⭐ مستواك <b>'+player.level+'</b> • مستوى الفتح <b>'+(b.unlock_level||b.locked_until)+'</b>';
  el('bChars').innerHTML='';
  el('bApplicants').innerHTML='<div class="locked-note">🔒 المبنى مقفول<br>'+esc(b.state_reason||'')+'<br>مفيش مهمة أو تطوير أو تسريع أو مهارات أو شخصيات هنا دلوقتي، وتقدمك ودخلك زي ما هما.</div>';
  el('unitRows').innerHTML='';
  el('bUpgrade').classList.add('hidden');el('bUpgradeGems').classList.add('hidden');
  el('bTrainBox').classList.add('hidden');el('bTrain').classList.add('hidden');return;
 }
 el('bChar').textContent=cleanChar;
 el('bSpeech').textContent=b.future
  ?'المبنى اتفتح يا زعيم ودخل نظام المهمات المستمر. طوّره، وكل تطوير يفتح مهمة مرتبطة به.'
  :s.say[Math.min(2,Math.floor(((b.display_level||b.level)-1)/3))];
 el('bUpgrade').classList.toggle('hidden',!b.development_eligible&&b.state_status!=='open_max_level');el('bUpgradeGems').classList.toggle('hidden',!b.development_eligible);
 el('bInfo').innerHTML=((b.staff&&b.staff.length)?'<b>'+esc(b.staff.map(function(x){return String(x).split(' — ')[0]}).join(' • '))+'</b><br>':'')+'👑 هيبة <b>'+ratio(player.prestige,100)+'</b> • 💪 قوة <b>'+ratio(player.power==null?10:player.power,100)+'</b>'+((b.characters&&b.characters.length)?'<br>🌳 مهارات لحد رتبة <b>'+ratio(b.skill_max_rank||1,5)+'</b> — دوس شخصية لتطويرها.':'');
 var bMax=b.max_level||10;el('bUpgrade').disabled=!b.development_eligible;el('bUpgradeGems').disabled=!b.development_eligible;el('bUpgrade').textContent=b.level>=bMax?'👑 أعلى مستوى '+bMax+' لحد التحديث القادم':'⬆️ طوّر لمستوى '+(b.level+1)+' بـ '+Number(b.upgrade_cost||0).toLocaleString('en-US')+' 💵';
 el('bUpgrade').onclick=function(){upgradeBuilding(id)};
 el('bUpgradeGems').textContent='💎 سرّع التطوير بـ '+((b.level||1)*3)+' جوهرة (معاك '+(player.gems||0)+')';
 el('bUpgradeGems').onclick=function(){upgradeBuildingGems(id)};
 renderFamilyChars(id);
 renderApplicants(b);
 var cm=currentMission();
 if(b.open&&cm&&missionDest(cm)===id&&!cm.done&&cm.type!=='takeover'&&cm.type!=='decision'){
  var hint=cm.type==='building'?'طوّر المبنى من زر التطوير تحت.':cm.type==='linked'?(id==='bikers'||id==='mercenaries'?'نفّذ مهمة القوات من هنا واستلم نتيجتها.':b.future?'افتح رسالة مهمة من قائمة المهمات واحسم قرارها.':'دوس صورة شخصية من المبنى ونفّذ مهمتها الخاصة.'):cm.type==='troops'?'اكتب العدد قدام النوع ودوس بدء التدريب.':cm.type==='hired'?'اقبل طلبات التوظيف اللي تحت.':cm.type==='dialogues'?'دوس صورة أي شخصية وافتح حوارها.':'نفّذ المطلوب من الشاشة دي.';
  el('bApplicants').innerHTML='<div class="mission-banner">🎯 <b>مهمتك هنا:</b> '+esc(cm.title)+' ('+ratio(cm.progress,cm.target)+')<br>'+hint+'</div>'+el('bApplicants').innerHTML;
 }
 if(b.open&&cm&&cm.building===id&&!cm.done&&(cm.type==='takeover'||cm.type==='decision')){
  el('bApplicants').innerHTML='<button class="gold-btn" type="button" style="width:100%;min-height:48px" onclick="'+(cm.type==='takeover'?'startTakeover()':'startDecisionMission(\\''+cm.id+'\\')')+'">'+(cm.type==='takeover'?'⚔️ ابدأ الاستيلاء على مجمع الدراجين':'🎬 ابدأ مهمة: '+esc(cm.title))+'</button>'+el('bApplicants').innerHTML;
 }
 if(cm&&cm.building===id&&cm.done&&!cm.claimed){
  el('bApplicants').innerHTML='<button class="gold-btn" type="button" style="width:100%;min-height:48px" onclick="claimMission(\\''+cm.id+'\\',true)">🎁 استلم مكافأة: '+esc(cm.title)+'</button>'+el('bApplicants').innerHTML;
 }
 if(b.open&&id==='police'){
  el('bApplicants').innerHTML+='<div class="info-line">🔥 حرارة الشرطة دلوقتي <b>'+player.heat+'</b> — الرشوة بتنزلها 10 نقاط بـ 1,500 💵</div>'
   +'<button class="gold-btn" type="button" style="width:100%" onclick="payBribe()">💸 ادفع رشوة 1,500 💵</button>';
 }
 var trainable=!!(b.open&&b.trainable&&b.units&&b.units.length);
 el('bTrainBox').classList.toggle('hidden',!trainable);
 el('bTrain').classList.toggle('hidden',!trainable);
 var campHtml=trainable?'<div class="camp-line">🏕️ سعة المعسكر: <b>'+ratio(player.camp_used||0,player.camp_capacity||500)+'</b> — طوّر نادي الدراجين ومجمع المرتزقة لتوسيع السعة وفتح درجات قوات أعلى</div>':'';
 el('unitRows').innerHTML=campHtml+[1,2,3,4].map(function(tier){
  var cards=(b.units||[]).filter(function(u){return (u.tier||1)===tier});
  if(!cards.length)return '';
  return '<div class="tier-head">الأعضاء T'+tier+'</div><div class="tier-grid">'+cards.map(function(u){
   var locked=u.unlocked===false;
   return '<div class="tier-card'+(locked?' locked':'')+'"><div class="tc-photo"><img src="'+esc(u.image||'')+'" alt="'+esc(u.name)+'" loading="lazy" decoding="async">'+(locked?'<span class="tc-lock">🔒</span>':'')+'</div>'
    +'<b>'+esc(u.name)+'</b><div class="tc-stats"><span>العدد عندك <bdi dir="ltr">'+u.owned+'</bdi></span><span>قوة الفرد <bdi dir="ltr">'+(u.power||1)+'</bdi></span><span>سعر الفرد <bdi dir="ltr">'+u.cost.toLocaleString('en-US')+'</bdi> 💵</span>'
    +(locked?'<span>🔒 تتفتح عند مستوى مبنى <bdi dir="ltr">'+u.req+'</bdi></span>':'')+'</div>'
    +'<label>العدد <input type="number" inputmode="numeric" min="0" max="100" step="1" value="0" '+(locked?'disabled ':'')
    +'data-unit="'+esc(u.name)+'" data-cost="'+u.cost+'" oninput="updateTrainTotal()" aria-label="عدد '+esc(u.name)+'"></label></div>';
  }).join('')+'</div>';
 }).join('');
 el('bTrain').textContent='▶️ بدء التدريب';
 el('bTrain').onclick=startTraining;
 if(trainable){var owned=(b.units||[]).reduce(function(n,u){return n+(u.owned||0)},0);var dsp=player.dispatch;
  var dspDone=dsp&&dsp.ends_at<=Math.floor(Date.now()/1000);
  var dspBtn=dspDone
   ? '<button class="gold-btn" type="button" style="width:100%;min-height:48px" onclick="claimDispatch()">🏆 استلام نتيجة المهمة والمكافآت</button>'
   : '<button class="gold-btn" type="button" style="width:100%;min-height:48px" '+(owned&&!dsp?'':'disabled ')+'onclick="dispatchMission(\\''+id+'\\')">⚔️ تنفيذ في مهمة'+(dsp?' — مهمة شغالة لحد '+new Date(dsp.ends_at*1000).toLocaleTimeString('en-US'):' ('+owned+' فرد جاهز)')+'</button>';
  el('bApplicants').innerHTML+=dspBtn;}
 updateTrainTotal();
}

/* VEHICLES-CORE: مولّد من src/vehicles-core.mjs + road-network.json بواسطة tools/sync-ui.py — لا تعدّله هنا مباشرة */
// ── src/road-detector.js ──
// كشف الأسفلت من صورة الخريطة: RGB -> HSV، درجة أسفلت، Binary Mask.
// يعمل على ImageData من Canvas في المتصفح، وعلى بيانات خام في Node
// (الاختبارات)، ونفس منطق tools/extract-roads.py الذي استخرج الشبكة
// الفعلية من assets/v333/map-v333.webp إلى src/road-network.json.

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max];
}

// الأسفلت الليلي في الخريطة: داكن/متوسط ومنخفض التشبع، بينما المباني
// ذهبية دافئة والخضرة مشبعة والمياه زرقاء مشبعة.
function asphaltScore(r, g, b) {
  const [, s, v] = rgbToHsv(r, g, b);
  if (v > 0.55 || v < 0.04 || s > 0.38) return 0;
  return (1 - s) * (1 - Math.abs(v - 0.28));
}

// Binary Mask من ImageData (Canvas) أو {data,width,height} خام.
function binaryRoadMask(imageData, threshold = 0.35) {
  const { data, width, height } = imageData;
  const mask = new Uint8Array(width * height);
  let roadPixels = 0;
  for (let i = 0; i < width * height; i++) {
    const score = asphaltScore(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (score >= threshold) { mask[i] = 1; roadPixels++; }
  }
  return { mask, width, height, roadPixels,
           coverage: roadPixels / (width * height) };
}

// قراءة صورة خريطة عبر Canvas في المتصفح وإرجاع الـBinary Mask.
function detectRoadsFromImage(img, threshold = 0.35) {
  if (typeof document === "undefined")
    throw new Error("detectRoadsFromImage يحتاج Canvas في المتصفح");
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return binaryRoadMask(
    ctx.getImageData(0, 0, canvas.width, canvas.height), threshold);
}

// ── src/road-centerline.js ──
// خطوط منتصف الطرق: Skeletonization (Zhang-Suen thinning) على الـ
// Binary Mask لاستخراج هيكل بعرض بكسل واحد، وبناء شبكة المقاطع
// المستخرجة هندسيًا (src/road-network.json) وقناع طريق للاستعلام.

const key = (p) => p[0].toFixed(3) + "," + p[1].toFixed(3);
// أبعاد صورة الخريطة الفعلية: كل المسافات والسرعات والأطوال بالبكسل،
// لأن 1% أفقي = 11.52px بينما 1% رأسي = 20.48px؛ حسابها بوحدات %
// كان يشوّه المسافات الرأسية بنسبة 2048/1152.
const MAP_W = 1152;
const MAP_H = 2048;
const toPx = (p) => [p[0] / 100 * MAP_W, p[1] / 100 * MAP_H];
const fromPx = (p) => [p[0] / MAP_W * 100, p[1] / MAP_H * 100];
const pctWidthToPx = (v) => v / 100 * MAP_W;
// مسافة إقليدية بالبكسل الفعلي بين نقطتين بإحداثيات %.
const dist = (a, b) => {
  const A = toPx(a), B = toPx(b);
  return Math.hypot(B[0] - A[0], B[1] - A[1]);
};

// ترقيق Zhang-Suen: يحذف بكسلات الحافة تكراريًا حتى يبقى الهيكل
// المركزي (خط المنتصف) بعرض بكسل واحد دون قطع الاتصال.
function skeletonize(maskIn, widthIn, heightIn) {
  // حشو ببكسل صفر حول القناع حتى تُرقَّق الطرق الملامسة للحدود أيضًا
  const width = widthIn + 2, height = heightIn + 2;
  const img = new Uint8Array(width * height);
  for (let y = 0; y < heightIn; y++)
    img.set(maskIn.subarray(y * widthIn, (y + 1) * widthIn), (y + 1) * width + 1);
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height)
    ? 0 : img[y * width + x];
  let changed = true, iterations = 0;
  while (changed && iterations < 500) {
    changed = false; iterations++;
    for (let step = 0; step < 2; step++) {
      const remove = [];
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        if (!img[y * width + x]) continue;
        const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y),
              p5 = at(x + 1, y + 1), p6 = at(x, y + 1), p7 = at(x - 1, y + 1),
              p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
        const neighbors = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (neighbors < 2 || neighbors > 6) continue;
        const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
        let transitions = 0;
        for (let i = 0; i < 8; i++) if (!seq[i] && seq[i + 1]) transitions++;
        if (transitions !== 1) continue;
        if (step === 0 ? (p2 * p4 * p6 || p4 * p6 * p8)
                       : (p2 * p4 * p8 || p2 * p6 * p8)) continue;
        remove.push(y * width + x);
      }
      if (remove.length) {
        changed = true;
        for (const i of remove) img[i] = 0;
      }
    }
  }
  const skeleton = new Uint8Array(widthIn * heightIn);
  let pixels = 0;
  for (let y = 0; y < heightIn; y++) {
    skeleton.set(img.subarray((y + 1) * width + 1, (y + 1) * width + 1 + widthIn),
                 y * widthIn);
  }
  for (const v of skeleton) pixels += v;
  return { skeleton, width: widthIn, height: heightIn, pixels, iterations };
}

// نقاط خط المنتصف من الهيكل، بإحداثيات % من الصورة.
function centerlinePoints(skel) {
  const pts = [];
  for (let y = 0; y < skel.height; y++) for (let x = 0; x < skel.width; x++)
    if (skel.skeleton[y * skel.width + x])
      pts.push([x / skel.width * 100, y / skel.height * 100]);
  return pts;
}

// شبكة: عقد = تقاطعات/نهايات المقاطع الصالحة فقط، حواف = المقاطع.
function buildNetwork(data) {
  const nodes = [], index = new Map(), adj = [];
  const nodeId = (p) => {
    const k = key(p);
    if (!index.has(k)) {
      index.set(k, nodes.length);
      nodes.push([p[0], p[1]]);
      adj.push([]);
    }
    return index.get(k);
  };
  const edges = [];
  for (const s of data.segments) {
    if (!s.valid) continue; // مقطع ضعيف الثقة: ممنوع على المركبات
    const a = nodeId(s.a), b = nodeId(s.b);
    const e = { a, b, width: s.width, length: dist(s.a, s.b) };
    edges.push(e);
    adj[a].push({ to: b, edge: e });
    adj[b].push({ to: a, edge: e });
  }
  return { nodes, adj, edges, mapSize: data.map_size || [MAP_W, MAP_H] };
}

// قناع طريق هندسي: بُعد النقطة بالبكسل عن خط منتصف أقرب مقطع صالح
// مقسومًا على نصف عرضه بالبكسل؛ <=1 داخل الأسفلت، وقريب من صفر
// على المنتصف بالضبط. عرض المقطع مسجل % من عرض الخريطة.
function roadMaskAt(net, x, y) {
  let best = Infinity, bestEdge = null, bestDistPx = Infinity;
  const P = toPx([x, y]);
  for (const e of net.edges) {
    const A = toPx(net.nodes[e.a]), B = toPx(net.nodes[e.b]);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(P[0] - (A[0] + dx * t), P[1] - (A[1] + dy * t));
    const ratio = d / (pctWidthToPx(e.width) / 2);
    if (ratio < best) { best = ratio; bestEdge = e; bestDistPx = d; }
  }
  return { inside: best <= 1, ratio: best, edge: bestEdge, distPx: bestDistPx };
}

// أركان بصمة المركبة (مستطيل موجّه) بإحداثيات %: الطول على اتجاه
// الحركة heading (راديان في فضاء البكسل) والعرض عمودي عليه.
function footprintCorners(center, heading, vehicle, margin = 0) {
  const c = toPx(center);
  const hl = pctWidthToPx(vehicle.length + 2 * margin) / 2;
  const hw = pctWidthToPx(vehicle.width + 2 * margin) / 2;
  const ux = Math.cos(heading), uy = Math.sin(heading);
  const vx = -uy, vy = ux;
  return [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]].map(([a, b]) =>
    fromPx([c[0] + a * ux + b * vx, c[1] + a * uy + b * vy]));
}

// البصمة الكاملة داخل الأسفلت؟ عينات شبكية كل ~2.5px على كامل
// مستطيل المركبة الموجّه، وكل عينة لازم تقع داخل اتحاد مقاطع
// الأسفلت الصالحة — ده الفحص اللي بيغطي الانعطاف، مش العرض بس.
function footprintInsideRoad(net, center, heading, vehicle, margin = 0) {
  const c = toPx(center);
  const L = pctWidthToPx(vehicle.length + 2 * margin);
  const W = pctWidthToPx(vehicle.width + 2 * margin);
  const ux = Math.cos(heading), uy = Math.sin(heading);
  const vx = -uy, vy = ux;
  // مقاطع مرشحة فقط: اللي ممكن تلمس البصمة (قربها من المركز)
  const diag = Math.hypot(L, W) / 2;
  const candidates = [];
  for (const e of net.edges) {
    const A = toPx(net.nodes[e.a]), B = toPx(net.nodes[e.b]);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((c[0] - A[0]) * dx + (c[1] - A[1]) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(c[0] - (A[0] + dx * t), c[1] - (A[1] + dy * t));
    if (d <= diag + pctWidthToPx(e.width) / 2)
      candidates.push({ A, B, dx, dy, len2, half: pctWidthToPx(e.width) / 2 });
  }
  if (!candidates.length) return false;
  const na = Math.max(2, Math.ceil(L / 2.5)), nb = Math.max(2, Math.ceil(W / 2.5));
  for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
    const a = -L / 2 + L * i / na, b = -W / 2 + W * j / nb;
    const px = c[0] + a * ux + b * vx, py = c[1] + a * uy + b * vy;
    let inside = false;
    for (const e of candidates) {
      let t = e.len2 ? ((px - e.A[0]) * e.dx + (py - e.A[1]) * e.dy) / e.len2 : 0;
      t = Math.max(0, Math.min(1, t));
      if (Math.hypot(px - (e.A[0] + e.dx * t), py - (e.A[1] + e.dy * t)) <= e.half) {
        inside = true; break;
      }
    }
    if (!inside) return false;
  }
  return true;
}

function isRoad(net, x, y) {
  if (!isFinite(x) || !isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100)
    return false;
  return roadMaskAt(net, x, y).inside;
}

// ── src/vehicle-system.js ──
// نظام المركبات: إعدادات سيارات الحراسة والدراجات الصغيرة جدًا،
// محاكاة حركة Delta Time بسرعة وتسارع وتباطؤ انعطاف ومنع تصادم،
// وتحويل إحداثيات الخريطة/الشاشة مع الزوم والتحريك.
// كل المسافات والسرعات بالبكسل الفعلي لصورة الخريطة 1152×2048.
//
// منع التصادم المتقاطع (مراجعة ChatGPT على PR #2):
// - اتجاهان متعاكسان على نفس الشارع: كل مركبة تنحرف يمينًا داخل
//   عرض الأسفلت الفعلي للمقطع حتى تتجاوز الأخرى بفجوة آمنة، ثم
//   تعود لخط المنتصف. لو المقطع أضيق من التجاوز، لا تدخل مركبة
//   مقطعًا مشغولًا بمركبة مقابلة أصلًا (أولوية لمن بداخله/الأقرب
//   لمدخله) بدل الدخول والوقوف وجهًا لوجه.
// - تقاطع/انعطاف: نقطة تعارض المسارين تُحسب هندسيًا، ومن دخل
//   منطقة التعارض أو وصلها أولًا يعبر، والآخر يبطئ ويقف قبلها
//   بمسافة تحفظ جسمه كاملًا خارج مسار العابر، ثم يستأنف.


const VEHICLE_CONFIG = {
  guardCars: 3,          // سيارات حراسة قليلة
  bikes: 4,              // دراجات تتجول
  // الأحجام بوحدة % من عرض الخريطة، صغيرة على مقاس المباني لكن
  // مقروءة على موبايل محمد: في لقطات v3.35 كانت السيارة 2.4×1.2
  // مستطيلًا داكنًا والدراجة 1.6×0.64 نقطة حمراء، فكُبّرت باعتدال
  // مع صور حقيقية من أعلى بنسبتها الأصلية بلا تمديد. عرض الشارع
  // النموذجي ~3% من العرض، وبصمة السيارة 1.3+هامش 0.5 تعدّي
  // أضيق مقطع مستخدم (2.13)، وعرضها يسمح لسيارتين متقابلتين
  // بالتجاوز بانحراف يمين داخل شارع بعرض 3% بلا جمود.
  // السرعة والتسارع بالبكسل/ثانية وبكسل/ثانية² على الصورة الفعلية:
  // سيارة ~37px/s ودراجة ~51px/s (نفس الإيقاع البصري السابق).
  car: { length: 2.5, width: 1.3, speed: 37, accel: 28 },
  bike: { length: 1.9, width: 0.86, speed: 51, accel: 42 },
  safetyMargin: 0.25,    // هامش أمان من حدود الأسفلت (% عرض)
  turnSlowFactor: 0.45,  // تباطؤ عند الانعطاف
  turnSlowDistPx: 35,    // بدء التباطؤ قبل الانعطاف بهذه المسافة (px)
  followGapPx: 4,        // فجوة أمان إضافية بين مركبتين متتاليتين (px)
  yieldLookaheadPx: 210, // مدى كشف نقطة تعارض تقاطع/انعطاف (px)
  headOnLookaheadPx: 175,// مدى كشف مركبة مقابلة للانحراف يمينًا (px)
  laneShiftRatePx: 24,   // سرعة الانحراف الجانبي للتجاوز (px/s)
  conflictGapPx: 3,      // فجوة وقوف قبل منطقة تعارض التقاطع (px)
};

// أبعاد المركبة بالبكسل الفعلي.
function vehicleDimsPx(vehicle) {
  return {
    lengthPx: pctWidthToPx(vehicle.length),
    widthPx: pctWidthToPx(vehicle.width),
  };
}

// تحويل إحداثيات الخريطة % إلى شاشة مع الزوم والتحريك (نفس نظام الواجهة).
function mapToScreen(p, view) {
  return [view.tx + (p[0] / 100) * view.w * view.scale,
          view.ty + (p[1] / 100) * view.h * view.scale];
}
function screenToMap(p, view) {
  return [((p[0] - view.tx) / (view.w * view.scale)) * 100,
          ((p[1] - view.ty) / (view.h * view.scale)) * 100];
}

// أقصى انحراف جانبي عن خط المنتصف يبقي بصمة المركبة كاملة داخل
// عرض أسفلت مقطع معلوم العرض (% من عرض الخريطة)؛ صفر لو مجهول.
function maxLaneOffsetPx(edgeWidth, vehicle) {
  if (!edgeWidth || !isFinite(edgeWidth)) return 0;
  return Math.max(0, pctWidthToPx(edgeWidth) / 2 -
    vehicleDimsPx(vehicle).widthPx / 2 - 0.5);
}

// هل يتسع مقطع بعرض معلوم لتجاوز مركبتين متقابلتين بفجوة آمنة؟
function passingFits(edgeWidth, a, b) {
  const sep = (vehicleDimsPx(a).widthPx + vehicleDimsPx(b).widthPx) / 2 + 2;
  return maxLaneOffsetPx(edgeWidth, a) + maxLaneOffsetPx(edgeWidth, b) >= sep;
}

// مفتاح هندسي لمقطع مسار (طرفاه بلا ترتيب) لمقارنة مقطعين.
function segKey(p, q) {
  const a = p[0].toFixed(3) + "," + p[1].toFixed(3);
  const b = q[0].toFixed(3) + "," + q[1].toFixed(3);
  return a < b ? a + "|" + b : b + "|" + a;
}

let nextVehicleId = 1; // أولوية حاسمة عند تساوي الوصول لنقطة التعارض

// محاكاة حركة على مسار: سرعة وتسارع وتباطؤ عند الانعطاف، Delta Time،
// المركز على خط المنتصف إلا انحراف تجاوز مؤقت داخل الأسفلت،
// والتقدم والسرعة والمسافات كلها بالبكسل الفعلي.
class VehicleSim {
  constructor(route, vehicle, delay = 0) {
    this.id = nextVehicleId++;
    this.route = route; this.vehicle = vehicle;
    this.delay = Math.max(0, delay); // تأخير انطلاق صريح بالثواني
    this.seg = 0; this.segDist = 0; this.speed = 0; this.done = false;
    this.launched = false; // لم تنطلق بعد: تنتظر خلو نقطة البداية
    this.centerPos = route[0].point.slice(); // على خط المنتصف دائمًا
    this.offsetVec = [0, 0]; // انحراف تجاوز بالبكسل عن المنتصف
    this.pos = route[0].point.slice();
    this.heading = this.#segHeading(0);
    this.segLens = [];
    for (let i = 1; i < route.length; i++)
      this.segLens.push(dist(route[i - 1].point, route[i].point));
    this.routeLengthPx = this.segLens.reduce((a, b) => a + b, 0);
  }
  // اتجاه المقطع في فضاء البكسل (محور y أطول: 20.48px لكل 1%).
  #segHeading(i) {
    const a = toPx(this.route[i].point);
    const b = toPx(this.route[Math.min(i + 1, this.route.length - 1)].point);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  get edge() { return this.route[Math.min(this.seg + 1, this.route.length - 1)].edge; }
  // التقدم الكلي على المسار بالبكسل من نقطة البداية.
  progressPx() {
    let p = this.segDist;
    for (let i = 0; i < this.seg && i < this.segLens.length; i++) p += this.segLens[i];
    return p;
  }
  // pos = نقطة خط المنتصف + انحراف التجاوز الحالي (بكسل).
  #updatePos() {
    const c = toPx(this.centerPos);
    this.pos = fromPx([c[0] + this.offsetVec[0], c[1] + this.offsetVec[1]]);
  }
  // نقاط المسار من بداية المقطع الحالي بالبكسل، مع مسافة موقعة من
  // المركز الحالي (سالبة لما خلفه داخل المقطع) حتى مدى الكشف.
  #pathAheadPx(lookaheadPx) {
    const pts = [];
    let d = -this.segDist;
    for (let i = this.seg; i < this.route.length; i++) {
      pts.push({ p: toPx(this.route[i].point), d: d });
      if (d > lookaheadPx) break;
      if (i < this.segLens.length) d += this.segLens[i];
    }
    return pts;
  }
  // أول نقطة تعارض بين مساري ومسار أخرى (تقاطع أو انعطاف عابر)،
  // بمسافتها الموقعة على كل مسار؛ المقاطع المتوازية/المتطابقة
  // ليست تعارض تقاطع (يعالجها التتبع والتجاوز المتقابل).
  #conflictWith(other) {
    const mine = this.#pathAheadPx(VEHICLE_CONFIG.yieldLookaheadPx);
    const theirs = other.#pathAheadPx(VEHICLE_CONFIG.yieldLookaheadPx);
    let best = null;
    for (let i = 1; i < mine.length; i++) {
      const a = mine[i - 1], b = mine[i];
      const abx = b.p[0] - a.p[0], aby = b.p[1] - a.p[1];
      const abLen = Math.hypot(abx, aby);
      if (!abLen) continue;
      for (let j = 1; j < theirs.length; j++) {
        const c = theirs[j - 1], e = theirs[j];
        const cex = e.p[0] - c.p[0], cey = e.p[1] - c.p[1];
        const ceLen = Math.hypot(cex, cey);
        if (!ceLen) continue;
        const denom = abx * cey - aby * cex;
        if (Math.abs(denom) < 1e-9) continue; // متوازيان
        const t = ((c.p[0] - a.p[0]) * cey - (c.p[1] - a.p[1]) * cex) / denom;
        const u = ((c.p[0] - a.p[0]) * aby - (c.p[1] - a.p[1]) * abx) / denom;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const dMe = a.d + t * abLen;
        const dOther = c.d + u * ceLen;
        // تعارض عبرته إحدانا بالكامل لا يحجب تعارضًا لاحقًا صالحًا
        if (dMe < -45 || dOther < -45) continue;
        if (!best || dMe < best.dMe) best = { dMe: dMe, dOther: dOther };
      }
    }
    return best;
  }
  step(dt, others = []) {
    if (this.done) return this.pos;
    if (this.delay > 0) { // واقفة قبل الانطلاق: لا حركة ولا سرعة سالبة
      this.delay = Math.max(0, this.delay - dt);
      this.speed = 0;
      if (this.delay > 0) return this.pos;
      // انتهى التأخير الآن: فحص خلو نقطة البداية في نفس الخطوة
    }
    const v = this.vehicle;
    const dims = vehicleDimsPx(v);
    if (!this.launched) {
      // لا انطلاق فوق مركبة لسه عند نقطة البداية (دورية/مهمة
      // انطلقت قبلي من نفس النقطة): أنتظر مخفية حتى تبتعد بفجوة
      // آمنة. الأولوية للأقدم حتى لا تنتظر مركبتان بعضهما للأبد.
      const me0 = toPx(this.pos);
      for (const o of others) {
        if (o === this || o.done || o.delay > 0) continue;
        if (!o.launched && o.id > this.id) continue;
        const op = toPx(o.pos);
        const oDims = vehicleDimsPx(o.vehicle);
        const minGap = (dims.lengthPx + oDims.lengthPx) / 2 +
          VEHICLE_CONFIG.followGapPx;
        if (Math.hypot(op[0] - me0[0], op[1] - me0[1]) < minGap) {
          this.delay = dt; // أبقى مخفية وأعيد الفحص الإطار الجاي
          this.speed = 0;
          return this.pos;
        }
      }
      this.launched = true;
    }
    const segLen = this.segLens[this.seg];
    const remaining = segLen - this.segDist;
    const isLast = this.seg === this.route.length - 2;
    // سرعة مستهدفة: تباطؤ قبل الانعطاف/النهاية
    let target = v.speed;
    if (!isLast && remaining < VEHICLE_CONFIG.turnSlowDistPx)
      target = v.speed * VEHICLE_CONFIG.turnSlowFactor;
    if (isLast) target = Math.min(v.speed, Math.sqrt(2 * v.accel * Math.max(remaining, 0)) + 0.5);
    const me = toPx(this.pos);
    const meCenter = toPx(this.centerPos);
    const ux = Math.cos(this.heading), uy = Math.sin(this.heading);
    const rx = -uy, ry = ux; // يمين اتجاه الحركة في فضاء البكسل
    let maxMove = Infinity;
    let desiredOffset = 0; // انحراف يمين مطلوب لتجاوز متقابل
    const myEdgeWidth = this.edge ? this.edge.width : null;
    const myMaxOffset = maxLaneOffsetPx(myEdgeWidth, v);
    for (const o of others) {
      if (o === this || o.done) continue;
      const op = toPx(o.pos);
      const oDims = vehicleDimsPx(o.vehicle);
      const ahead = (op[0] - me[0]) * ux + (op[1] - me[1]) * uy;
      const lateral = Math.abs((op[0] - me[0]) * rx + (op[1] - me[1]) * ry);
      const dot = ux * Math.cos(o.heading) + uy * Math.sin(o.heading);
      const minGap = (dims.lengthPx + oDims.lengthPx) / 2 + VEHICLE_CONFIG.followGapPx;
      // ── متقابلان على نفس الشارع: انحراف يمين للتجاوز ──
      const oc = toPx(o.centerPos);
      const aheadCenter = (oc[0] - meCenter[0]) * ux + (oc[1] - meCenter[1]) * uy;
      const lateralCenter = Math.abs((oc[0] - meCenter[0]) * rx +
                                     (oc[1] - meCenter[1]) * ry);
      const headOn = dot < -0.7 &&
        lateralCenter < (dims.widthPx + oDims.widthPx) / 2 + 6 &&
        aheadCenter < VEHICLE_CONFIG.headOnLookaheadPx &&
        aheadCenter > -minGap;
      if (headOn && passingFits(myEdgeWidth, v, o.vehicle)) {
        // كل واحدة تنحرف نصف الفصل المطلوب، ومن يحدّها عرض
        // الأسفلت تعوّضها الأخرى بباقي الفصل؛ المتأخرة انطلاقًا
        // لا تنحرف، فأنحرف أنا الفصل كله بحد عرض الأسفلت.
        const sep = (dims.widthPx + oDims.widthPx) / 2 + VEHICLE_CONFIG.followGapPx;
        const otherMax = maxLaneOffsetPx(myEdgeWidth, o.vehicle);
        const mine = o.delay > 0 ? sep - lateral
          : Math.max(sep / 2, sep - otherMax);
        desiredOffset = Math.max(desiredOffset, Math.min(myMaxOffset, mine));
      }
      // ── مقطع ضيق لا يتسع للتجاوز: لا دخول على مقابلة بداخله ──
      // الاتجاه يُقارن بترتيب طرفي المقطع لا باتجاه الحركة الحالي،
      // لأن القادمة لمدخله قد تكون عمودية على من بداخله.
      if (!isLast) {
        const nextA = this.route[this.seg + 1].point;
        const nextB = this.route[this.seg + 2].point;
        const nextEdge = this.route[this.seg + 2].edge;
        const nextWidth = nextEdge ? nextEdge.width : null;
        if (nextWidth && !passingFits(nextWidth, v, o.vehicle)) {
          const nextKey = segKey(nextA, nextB);
          const oSeg = Math.min(o.seg, o.route.length - 2);
          const oKey = segKey(o.route[oSeg].point, o.route[oSeg + 1].point);
          // مقابلة الاتجاه على المقطع نفسه: طرفاها بترتيب معكوس
          const samePoint = (p, q) =>
            Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9;
          let yieldEntry = false;
          if (oKey === nextKey &&
              samePoint(o.route[oSeg].point, nextB)) yieldEntry = true;
          else if (oSeg + 2 < o.route.length &&
                   segKey(o.route[oSeg + 1].point, o.route[oSeg + 2].point) === nextKey &&
                   samePoint(o.route[oSeg + 1].point, nextB)) {
            // كلانا على وشك دخوله من طرفيه: الأقرب لمدخله يعبر
            const oRemaining = o.segLens[oSeg] - o.segDist;
            yieldEntry = oRemaining < remaining - 6 ||
              (Math.abs(oRemaining - remaining) <= 6 && o.id < this.id);
          }
          if (yieldEntry) {
            // أقف قبل مدخل المقطع بمسافة منطقة تعارض كاملة، حتى
            // لا أكون واقفة في مسار خروجها لو انعطفت نحوي عند العقدة
            const oOffset = Math.hypot(o.offsetVec[0], o.offsetVec[1]);
            const stopDist = remaining - dims.lengthPx / 2 -
              oDims.widthPx / 2 - VEHICLE_CONFIG.conflictGapPx - oOffset -
              dims.lengthPx;
            maxMove = Math.min(maxMove, Math.max(0, stopDist));
            target = Math.min(target,
              Math.sqrt(2 * v.accel * Math.max(0, stopDist)));
          }
        }
      }
      // ── تعارض تقاطع/انعطاف: أولوية لمن دخل أو وصل أولًا ──
      // بلا بوابة اتجاه: المنعطف أمام قادم مستقيم اتجاهاهما
      // متعاكسان الآن، لكن مقطع انعطافه يعبر مسار القادم، ولازم
      // ينتظر قبل نقطة الانعطاف. المقاطع المتوازية/المتطابقة
      // يستبعدها حساب التقاطع نفسه.
      {
        const conflict = this.#conflictWith(o);
        if (conflict) {
          // المنطقة تشمل إزاحة تجاوز كل مركبة: جسمها المنحرف
          // يمينًا قد يقص ركن العابرة رغم وقوف مركزها خارج المنطقة
          const myOffset = Math.hypot(this.offsetVec[0], this.offsetVec[1]);
          const oOffset = Math.hypot(o.offsetVec[0], o.offsetVec[1]);
          const myZone = dims.lengthPx / 2 + oDims.widthPx / 2 +
            VEHICLE_CONFIG.conflictGapPx + oOffset;
          const oZone = oDims.lengthPx / 2 + dims.widthPx / 2 +
            VEHICLE_CONFIG.conflictGapPx + myOffset;
          const dMe = conflict.dMe, dOther = conflict.dOther;
          if (dMe > -myZone && dOther > -oZone &&
              dMe < VEHICLE_CONFIG.yieldLookaheadPx) {
            // من دخل منطقة التعارض أولًا حجزها: الأخرى تنتظر
            // خارجها حتى لو كانت أسرع وصولًا لمركزها.
            const meInZone = dMe < myZone;
            const oInZone = dOther < oZone;
            let yieldNow;
            if (meInZone && !oInZone) yieldNow = false;
            else if (oInZone && !meInZone) yieldNow = true;
            else if (meInZone && oInZone) yieldNow = false; // أكمل العبور
            else {
              const meArrival = dMe - myZone, oArrival = dOther - oZone;
              yieldNow = oArrival < meArrival - 6 ||
                (Math.abs(oArrival - meArrival) <= 6 && o.id < this.id);
            }
            if (yieldNow) {
              // أقف أبعد بطول مركبة: لو انعطفت العابرة نحوي بعد
              // نقطة التعارض، يلحق انحراف التجاوز يتكوّن قبل لقائنا
              const stopDist = dMe - myZone - dims.lengthPx;
              maxMove = Math.min(maxMove, Math.max(0, stopDist));
              target = Math.min(target,
                Math.sqrt(2 * v.accel * Math.max(0, stopDist)));
            }
          }
        }
      }
      // ── تتبع ومنع صدم من الخلف/الأمام في نفس الممر ──
      if (ahead <= 0) continue;
      if (lateral > (dims.widthPx + oDims.widthPx) / 2 + 2) continue;
      if (ahead < minGap + dims.lengthPx * 1.2) target = Math.min(target, Math.max(0, o.speed));
      maxMove = Math.min(maxMove, Math.max(0, ahead - minGap));
    }
    // انحراف التجاوز يتحرك بسلاسة حتى لو واقفة، وبحد عرض المقطع
    // الحالي حتى لا تخرج البصمة عن الأسفلت عند الانعطاف لمقطع أضيق.
    const targetVec = [rx * desiredOffset, ry * desiredOffset];
    const dvx = targetVec[0] - this.offsetVec[0];
    const dvy = targetVec[1] - this.offsetVec[1];
    const dvLen = Math.hypot(dvx, dvy);
    const shift = VEHICLE_CONFIG.laneShiftRatePx * dt;
    if (dvLen > 0) {
      const k = Math.min(1, shift / dvLen);
      this.offsetVec = [this.offsetVec[0] + dvx * k,
                        this.offsetVec[1] + dvy * k];
    }
    const offLen = Math.hypot(this.offsetVec[0], this.offsetVec[1]);
    if (offLen > myMaxOffset && offLen > 0) {
      const k = myMaxOffset / offLen;
      this.offsetVec = [this.offsetVec[0] * k, this.offsetVec[1] * k];
    }
    this.speed += Math.max(-v.accel * dt, Math.min(v.accel * dt, target - this.speed));
    let move = Math.min(this.speed * dt, maxMove);
    if (move <= 0) {
      this.speed = Math.min(this.speed, 0);
      this.#updatePos(); // الانحراف الجانبي وحده قد يحل الوقوف المتقابل
      return this.pos;
    }
    while (move > 0 && !this.done) {
      const left = this.segLens[this.seg] - this.segDist;
      if (move < left) {
        this.segDist += move; move = 0;
      } else {
        move -= left;
        this.seg++;
        this.segDist = 0;
        if (this.seg >= this.route.length - 1) {
          this.done = true;
          this.centerPos = this.route[this.route.length - 1].point.slice();
          break;
        }
      }
      const p = this.route[this.seg].point, q = this.route[this.seg + 1].point;
      const L = this.segLens[this.seg], t = L ? this.segDist / L : 0;
      this.centerPos = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      // الدوران يطابق اتجاه المقطع الحالي بالضبط: لا تأخر زاوي
      // يجعل جسم المركبة مائلًا عن الأسفلت أثناء الانعطاف.
      this.heading = this.#segHeading(this.seg);
    }
    this.#updatePos();
    return this.pos;
  }
}

// ── src/road-pathfinder.js ──
// البحث عن المسارات: A* على شبكة خطوط المنتصف الصالحة، تحقق هندسي
// كامل (validatePath)، ولا بديل عشوائي عند تعذر المسار.



// أقرب نقطة على خط منتصف مقطع صالح (بوابة خروج من مبنى/وجهة).
// الإسقاط والمسافة بالبكسل الفعلي 1152×2048، وmaxDist بالبكسل
// (الافتراضي 161px ≈ 14% من عرض الخريطة).
function nearestRoadPoint(net, p, maxDist = 161, vehicle = null) {
  if (!Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1])) return null;
  const P = toPx(p);
  let best = null;
  for (const e of net.edges) {
    if (vehicle && !footprintFits(e.width, vehicle)) continue;
    const A = toPx(net.nodes[e.a]), B = toPx(net.nodes[e.b]);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const a = net.nodes[e.a], b = net.nodes[e.b];
    const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = dist(p, q); // بكسل فعلي
    if (!best || d < best.dist) best = { point: q, dist: d, edge: e, t };
  }
  return best && best.dist <= maxDist ? best : null;
}

// بصمة المركبة داخل عرض الطريق؟ العرض بوحدة % من عرض الخريطة،
// وطول المركبة على محور الطريق فلا يؤثر في العرض إلا عند الانعطاف.
function footprintFits(edgeWidth, vehicle, margin = VEHICLE_CONFIG.safetyMargin) {
  return vehicle.width + 2 * margin <= edgeWidth;
}

// A* على شبكة المقاطع الصالحة، مع رفض أي مقطع لا تتسع له بصمة المركبة.
function findRoute(net, fromPoint, toPoint, vehicle) {
  const start = nearestRoadPoint(net, fromPoint, 161, vehicle);
  const goal = nearestRoadPoint(net, toPoint, 161, vehicle);
  if (!start || !goal) return null;
  if (!footprintFits(start.edge.width, vehicle) ||
      !footprintFits(goal.edge.width, vehicle)) return null;
  // عقد افتراضية لبداية/نهاية على منتصف مقطع: نصلها بطرفي مقطعها
  const N = net.nodes.length;
  const extra = new Map([
    [N, [{ to: start.edge.a, edge: start.edge }, { to: start.edge.b, edge: start.edge }]],
    [N + 1, [{ to: goal.edge.a, edge: goal.edge }, { to: goal.edge.b, edge: goal.edge }]],
  ]);
  const pos = (i) => i === N ? start.point : i === N + 1 ? goal.point : net.nodes[i];
  const neighbors = (i) => {
    const base = i < N ? net.adj[i] : extra.get(i);
    const out = base.filter(({ edge }) => footprintFits(edge.width, vehicle))
      .map(({ to, edge }) => ({ to, edge, cost: dist(pos(i), pos(to)) }));
    if (i === start.edge.a || i === start.edge.b)
      out.push({ to: N, edge: start.edge, cost: dist(pos(i), start.point) });
    if (i === goal.edge.a || i === goal.edge.b)
      out.push({ to: N + 1, edge: goal.edge, cost: dist(pos(i), goal.point) });
    if (start.edge === goal.edge && (i === N || i === N + 1))
      out.push({ to: i === N ? N + 1 : N, edge: start.edge, cost: dist(start.point, goal.point) });
    return out;
  };
  const g = new Map([[N, 0]]), prev = new Map(), open = new Set([N]);
  const h = (i) => dist(pos(i), goal.point);
  while (open.size) {
    let u = null, bestF = Infinity;
    for (const i of open) {
      const f = (g.get(i) ?? Infinity) + h(i);
      if (f < bestF) { bestF = f; u = i; }
    }
    if (u === N + 1) break;
    open.delete(u);
    for (const { to, edge, cost } of neighbors(u)) {
      const ng = g.get(u) + cost;
      if (ng < (g.get(to) ?? Infinity)) {
        g.set(to, ng);
        prev.set(to, { from: u, edge });
        open.add(to);
      }
    }
  }
  if (!prev.has(N + 1) && N + 1 !== N) return null; // لا مسار: لا بديل عشوائي
  const path = [];
  let cur = N + 1;
  while (cur !== N) {
    const p = prev.get(cur);
    if (!p) return null;
    path.unshift({ point: pos(cur), edge: p.edge });
    cur = p.from;
  }
  path.unshift({ point: start.point, edge: start.edge });
  // دمج النقط على نفس الخط المستقيم: نقاط انعطاف واضحة فقط
  const out = [];
  for (const step of path) {
    out.push(step);
    while (out.length >= 3) {
      const a = out[out.length - 3].point, b = out[out.length - 2].point,
            c = out[out.length - 1].point;
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) < 1e-9) out.splice(out.length - 2, 1); else break;
    }
  }
  return out;
}


// كل عينة كثيفة على المسار داخل الأسفلت ومركزها على المنتصف،
// والبصمة الكاملة للمركبة (مستطيل موجّه) داخل اتحاد الأسفلت:
// على المقاطع المستقيمة باتجاه المقطع، وأثناء الانعطاف على
// مسار الحركة الفعلي — مش فحص عرض الطريق بس.
function validatePath(net, path, vehicle = VEHICLE_CONFIG.bike) {
  if (!Array.isArray(path) || path.length < 2) return false;
  const pts = path.map(p => Array.isArray(p) ? p : p.point);
  const headingOf = (a, b) => {
    const A = toPx(a), B = toPx(b);
    return Math.atan2(B[1] - A[1], B[0] - A[0]);
  };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const heading = headingOf(a, b);
    const steps = Math.max(4, Math.ceil(dist(a, b) / 4)); // عينة كل 4px
    for (let sIdx = 0; sIdx <= steps; sIdx++) {
      const x = a[0] + (b[0] - a[0]) * sIdx / steps;
      const y = a[1] + (b[1] - a[1]) * sIdx / steps;
      const m = roadMaskAt(net, x, y);
      if (!m.inside || m.ratio > 0.35) return false;
      if (!footprintFits(m.edge.width, vehicle)) return false;
      if (!footprintInsideRoad(net, [x, y], heading, vehicle)) return false;
    }
  }
  // بصمة الانعطاف على مسار الحركة الفعلي: محاكاة كاملة بنفس
  // VehicleSim (تباطؤ ودوران سلس) وفحص المستطيل الموجّه كل خطوة،
  // لأن المركبة لا تدور حول محورها عند رأس التقاطع بل تعبره.
  const sim = new VehicleSim(pts.map(point => ({ point, edge: null })), vehicle);
  let guard = 0;
  while (!sim.done && guard++ < 30000) {
    sim.step(1 / 30);
    if (!footprintInsideRoad(net, sim.pos, sim.heading, vehicle)) return false;
  }
  if (!sim.done) return false;
  return true;
}

function getRoadPath(net, from, to, vehicle = VEHICLE_CONFIG.bike) {
  const route = findRoute(net, from, to, vehicle);
  if (!route) return null;
  if (!validatePath(net, route, vehicle)) {
    if (typeof console !== "undefined")
      console.error("DONDARO RoadSystem: مسار فشل التحقق الهندسي", from, to);
    return null;
  }
  return route;
}

// ── src/people-gates.js ──
// شبكة بوابات ومسارات أشخاص DONDARO: بوابة لبوابة على الأسفلت فقط.
// يعيد استخدام A* الحالي، بلا اختيار جار أو وجهة عشوائي.



// بصمة جسم الشخص عند مرجع خريطة 1152px: عرض 9px عمودي على اتجاه
// المشي وطول 18px على اتجاه المشي. القيم هنا % من عرض الخريطة،
// وهي الوحدة التي تستخدمها هندسة الطرق والمركبات.
const PEOPLE_BODY_WIDTH_PX = 9;
const PEOPLE_BODY_LENGTH_PX = 18;
const PEOPLE_BODY_SAFETY_GAP_PX = 1;
const PEOPLE_FOOTPRINT = Object.freeze({
  width: PEOPLE_BODY_WIDTH_PX / 1152 * 100,
  length: PEOPLE_BODY_LENGTH_PX / 1152 * 100,
});
const PEOPLE_MAX_TOTAL = 12;
const PEOPLE_MAX_ACTIVE = 8;
// عدالة طابور التفعيل: يجوز تجاوز منتظر محجوب مؤقتًا حتى لا يعطل
// النظام كله، لكن بعد حد التجاوز أو الانتظار يُحجز أول مكان شاغر له
// وحده، فلا يتأخر بلا حد بسبب ظروف بوابته.
const PEOPLE_QUEUE_MAX_SKIPS = 8;
const PEOPLE_QUEUE_AGING_SECONDS = 20;
const PEOPLE_EXIT_FIRST_STEP_PX = 12;

// [id, buildingId, x, y, allowedTypes, unlockLevelCurrentCode]
const GATE_ROWS = [
  ["training_center","training_center",27.5,15.6,["family","mercenaries"],30],
  ["bikers","bikers",56.4,15.6,["bikers","family"],null],
  ["mercenaries","mercenaries",77,15.6,["mercenaries","family"],null],
  ["residence","residence",27,26.2,["family","civilian"],32],
  ["hospital","hospital",56.5,26.2,["family","bikers","mercenaries","civilian"],null],
  ["heliport","heliport",66.5,20.9,["family","mercenaries"],34],
  ["market","market",20,38.3,["family","civilian","bikers"],36],
  ["palace","palace",55,38.3,["family","mercenaries"],null],
  ["casino","casino",80,38.3,["family","civilian"],null],
  ["family_home","training",20,50.4,["family"],null],
  ["bank","bank",52.5,50.4,["family","civilian"],null],
  ["court","court",80,50.4,["family","civilian"],null],
  ["garage","garage",20,62,["family","bikers"],null],
  ["workshop","workshop",52.5,62,["family","bikers"],38],
  ["fuel","fuel",83,62,["family","bikers","civilian"],40],
  ["safehouse","safehouse",20,73.8,["family","mercenaries"],42],
  ["weapons","weapons",49.5,73.8,["mercenaries","family"],44],
  ["tower","tower",80,73.8,["family"],null],
  ["police","police",20,87.4,["family","civilian"],null],
  ["prison","prison",49.5,87.4,["family","mercenaries"],46],
  ["power","power",80,87.4,["family"],48],
  ["port","port",17,87.4,["family","bikers","mercenaries"],null],
  ["station","station",46.5,87.4,["family","civilian","mercenaries"],50],
  ["range","range",77,87.4,["mercenaries","family"],null],
];
const PEOPLE_GATES = Object.freeze(GATE_ROWS.map((r, i) => Object.freeze({
  n: i + 1, id: r[0], buildingId: r[1], x: r[2], y: r[3],
  point: Object.freeze([r[2], r[3]]),
  // موضع دخول/انتظار وخروج واضح لكل بوابة على مركز الأسفلت المعتمد.
  // الإخفاء وحده لا يعني دخول المبنى: عند الوصول تنقل الشخصية إلى
  // entryPoint، وعند إعادة التفعيل تبدأ من exitPoint باتجاه مسارها.
  entryPoint: Object.freeze([r[2], r[3]]),
  exitPoint: Object.freeze([r[2], r[3]]),
  allowedPersonTypes: Object.freeze(r[4].slice()),
  unlockLevel: r[5],
  // اعتمد محمد صورة البوابات الحالية على الخريطة بقوله «اعتمدي»
  // في 2027-01-01؛ الاعتماد يشمل محاذاة مداخل البوابات الـ24 كلها.
  entranceAlignment: "APPROVED_BY_MOHAMED",
})));
const PEOPLE_GATE_BY_ID = Object.freeze(Object.fromEntries(PEOPLE_GATES.map(g => [g.id, g])));

// جداول وجهات ثابتة لكل فئة؛ تُصفّى وقت التشغيل بحالة فتح المبنى.
const PEOPLE_SCHEDULES = Object.freeze({
  family: Object.freeze(["family_home","palace","bank","hospital","bikers","casino","court","garage","tower","police","port","range","family_home"]),
  bikers: Object.freeze(["bikers","hospital","garage","port","bikers"]),
  mercenaries: Object.freeze(["mercenaries","hospital","palace","port","range","mercenaries"]),
  civilian: Object.freeze(["hospital","bank","casino","court","police","hospital"]),
});

function peopleGateEnabled(gate, opts = {}) {
  if (!gate) return false;
  if (opts.lockedBuildingIds && opts.lockedBuildingIds.has(gate.buildingId)) return false;
  // قائمة المباني المفتوحة من السيرفر مصدر حقيقة: غياب المبنى منها
  // يعني مقفولًا حتى لو بلغ اللاعب مستوى الفتح وكانت وظيفته غير منفذة.
  if (opts.unlockedBuildingIds) return opts.unlockedBuildingIds.has(gate.buildingId);
  const level = Number.isFinite(opts.level) ? opts.level : 1;
  return gate.unlockLevel === null || level >= gate.unlockLevel;
}

function validatePeopleGate(net, gate) {
  if (!gate || !Number.isFinite(gate.x) || !Number.isFinite(gate.y)) return false;
  const m = roadMaskAt(net, gate.x, gate.y);
  return m.inside && m.distPx <= 0.01;
}

// أركان مستطيل الجسم الموجّه 9×18 بإحداثيات % من الخريطة.
function peopleBodyCorners(pos, heading) {
  return footprintCorners(pos, heading, PEOPLE_FOOTPRINT);
}

// هندسة مقاطع الأسفلت بالبكسل تُحسب مرة واحدة لكل شبكة؛ فحص الجسم
// يحدث كل إطار، وإعادة تحويل كل المقاطع في كل مرة هدر بلا فائدة.
const PEOPLE_ROAD_GEOMETRY = new WeakMap();
function peopleRoadGeometry(net) {
  let geometry = PEOPLE_ROAD_GEOMETRY.get(net);
  if (!geometry) {
    geometry = net.edges.map(edge => {
      const A = toPx(net.nodes[edge.a]), B = toPx(net.nodes[edge.b]);
      const dx = B[0] - A[0], dy = B[1] - A[1];
      return { A, B, dx, dy, len2: dx * dx + dy * dy, half: pctWidthToPx(edge.width) / 2 };
    });
    PEOPLE_ROAD_GEOMETRY.set(net, geometry);
  }
  return geometry;
}

// كامل مستطيل الجسم فوق الأسفلت، لا نقطة القدم أو المركز فقط.
// شبكة عينات كل 2.5px على الأكثر على كامل المستطيل الموجّه 9×18،
// شاملة الأركان الأربعة كنقاط طرفية للشبكة، وكل عينة يجب أن تقع
// داخل اتحاد مقاطع الأسفلت الصالحة.
function peopleBodyInsideRoad(net, pos, heading) {
  if (!Array.isArray(pos) || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1]) ||
      !Number.isFinite(heading)) return false;
  const center = toPx(pos);
  const ux = Math.cos(heading), uy = Math.sin(heading);
  const vx = -uy, vy = ux;
  const diag = Math.hypot(PEOPLE_BODY_LENGTH_PX, PEOPLE_BODY_WIDTH_PX) / 2;
  const candidates = [];
  for (const edge of peopleRoadGeometry(net)) {
    let t = edge.len2
      ? ((center[0] - edge.A[0]) * edge.dx + (center[1] - edge.A[1]) * edge.dy) / edge.len2
      : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(center[0] - (edge.A[0] + edge.dx * t),
                         center[1] - (edge.A[1] + edge.dy * t));
    if (d <= diag + edge.half) candidates.push(edge);
  }
  if (!candidates.length) return false;
  const na = Math.ceil(PEOPLE_BODY_LENGTH_PX / 2.5);
  const nb = Math.ceil(PEOPLE_BODY_WIDTH_PX / 2.5);
  for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
    const along = -PEOPLE_BODY_LENGTH_PX / 2 + PEOPLE_BODY_LENGTH_PX * i / na;
    const across = -PEOPLE_BODY_WIDTH_PX / 2 + PEOPLE_BODY_WIDTH_PX * j / nb;
    const px = center[0] + along * ux + across * vx;
    const py = center[1] + along * uy + across * vy;
    let inside = false;
    for (const edge of candidates) {
      let t = edge.len2
        ? ((px - edge.A[0]) * edge.dx + (py - edge.A[1]) * edge.dy) / edge.len2
        : 0;
      t = Math.max(0, Math.min(1, t));
      if (Math.hypot(px - (edge.A[0] + edge.dx * t),
                     py - (edge.A[1] + edge.dy * t)) <= edge.half) {
        inside = true; break;
      }
    }
    if (!inside) return false;
  }
  return true;
}

// تداخل جسمين موجّهين باختبار المحاور الفاصلة SAT. لا توجد مسافة
// مركزية واحدة: شخصان في الاتجاه نفسه يحتاجان 18px طوليًا، بينما
// يكفي 9px عرضيًا عند السير جنبًا إلى جنب. safetyGapPx فجوة إضافية
// بين الجسمين، وتوزع بالتساوي على المستطيلين قبل الفحص.
function peopleBodiesOverlap(aPos, aHeading, bPos, bHeading,
                                    safetyGapPx = PEOPLE_BODY_SAFETY_GAP_PX) {
  const A = toPx(aPos), B = toPx(bPos);
  const dx = B[0] - A[0], dy = B[1] - A[1];
  const halfLength = PEOPLE_BODY_LENGTH_PX / 2 + safetyGapPx / 2;
  const halfWidth = PEOPLE_BODY_WIDTH_PX / 2 + safetyGapPx / 2;
  const bodies = [aHeading, bHeading].map(heading => ({
    ux: Math.cos(heading), uy: Math.sin(heading),
    vx: -Math.sin(heading), vy: Math.cos(heading),
  }));
  const axes = bodies.flatMap(body => [[body.ux, body.uy], [body.vx, body.vy]]);
  for (const [ax, ay] of axes) {
    const centerDistance = Math.abs(dx * ax + dy * ay);
    let radius = 0;
    for (const body of bodies) {
      radius += halfLength * Math.abs(ax * body.ux + ay * body.uy) +
                halfWidth * Math.abs(ax * body.vx + ay * body.vy);
    }
    if (centerDistance >= radius - 1e-9) return false;
  }
  return true;
}

function findPeopleGateRoute(net, fromGateId, toGateId) {
  const from = PEOPLE_GATE_BY_ID[fromGateId], to = PEOPLE_GATE_BY_ID[toGateId];
  if (!from || !to || from === to) return null;
  if (!validatePeopleGate(net, from) || !validatePeopleGate(net, to)) return null;
  const route = findRoute(net, from.point, to.point, PEOPLE_FOOTPRINT);
  if (!route || route.length < 2) return null;
  return route;
}

// وضع الجسم على المسار: مركز خط المنتصف، إزاحة الحارة اليمنى،
// واتجاه ينتقل تدريجيًا حول الانعطاف بدل قفزة 90 درجة عند نقطة
// التقاطع. الانتقال على 12px قبل النقطة و12px بعدها، والموضع
// والاتجاه متصلان عند حدود المقاطع.
const PEOPLE_TURN_BLEND_PX = 12;
function peopleRoutePoseAt(route, lens, seg, segDist, laneOffsetPx = 6) {
  const segmentPose = (index) => {
    const A = toPx(route[index].point), B = toPx(route[index + 1].point);
    const len = lens[index] || Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    const ux = (B[0] - A[0]) / len, uy = (B[1] - A[1]) / len;
    const off = peopleLaneOffsetPx(route[index + 1].edge || route[index].edge, laneOffsetPx);
    return {
      A, B, len, ux, uy, off,
      heading: Math.atan2(uy, ux),
      offsetVec: [-uy * off, ux * off],
    };
  };
  const current = segmentPose(seg);
  const t = Math.max(0, Math.min(1, segDist / current.len));
  const centerPx = [
    current.A[0] + (current.B[0] - current.A[0]) * t,
    current.A[1] + (current.B[1] - current.A[1]) * t,
  ];
  let heading = current.heading;
  let offsetVec = current.offsetVec.slice();
  const blendWith = (other, amount) => {
    let delta = other.heading - heading;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    heading += delta * amount;
    offsetVec = [
      offsetVec[0] + (other.offsetVec[0] - offsetVec[0]) * amount,
      offsetVec[1] + (other.offsetVec[1] - offsetVec[1]) * amount,
    ];
  };
  if (seg > 0 && segDist < PEOPLE_TURN_BLEND_PX) {
    // عند بداية المقطع amount=0.5، ثم يصل إلى اتجاه المقطع الحالي.
    const amount = 1 - (segDist + PEOPLE_TURN_BLEND_PX) / (PEOPLE_TURN_BLEND_PX * 2);
    blendWith(segmentPose(seg - 1), amount);
  } else if (seg + 1 < lens.length && segDist > current.len - PEOPLE_TURN_BLEND_PX) {
    // عند نهاية المقطع amount=0.5، مطابقًا لبداية المقطع التالي.
    const amount = (segDist - (current.len - PEOPLE_TURN_BLEND_PX)) /
      (PEOPLE_TURN_BLEND_PX * 2);
    blendWith(segmentPose(seg + 1), amount);
  }
  return {
    center: fromPx(centerPx),
    pos: fromPx([centerPx[0] + offsetVec[0], centerPx[1] + offsetVec[1]]),
    heading, ux: Math.cos(heading), uy: Math.sin(heading),
    off: Math.hypot(offsetVec[0], offsetVec[1]),
  };
}

function validatePeopleRoute(net, route, laneOffsetPx = 6) {
  if (!Array.isArray(route) || route.length < 2) return false;
  const lens = [];
  for (let i = 1; i < route.length; i++)
    lens.push(dist(route[i - 1].point, route[i].point));
  for (let seg = 0; seg < lens.length; seg++) {
    const len = lens[seg];
    if (!len) continue;
    // عينة كل 4px على الأكثر، شاملة طرفي كل مقطع. عند كل عينة يجب
    // أن يبقى مستطيل الجسم الكامل 9×18 داخل اتحاد الأسفلت، بالموضع
    // والاتجاه الفعليين أثناء الانعطاف التدريجي حول التقاطع.
    const steps = Math.max(2, Math.ceil(len / 4));
    for (let s = 0; s <= steps; s++) {
      const pose = peopleRoutePoseAt(route, lens, seg, len * s / steps, laneOffsetPx);
      if (!peopleBodyInsideRoad(net, pose.pos, pose.heading)) return false;
    }
  }
  return true;
}

function peopleLaneOffsetPx(edge, wanted = 6) {
  if (!edge || !Number.isFinite(edge.width)) return 0;
  // نصف عرض الأسفلت ناقص نصف عرض الجسم 4.5px وهامش 1px.
  return Math.max(0, Math.min(wanted, pctWidthToPx(edge.width) / 2 - 5.5));
}


// فحص غير متزامن لصلاحية البوابات وكل المسارات الموجهة. رقم الإصدار
// يمنع نتيجة فحص قديم من الكتابة فوق حالة شبكة طرق أحدث، وأي استثناء
// ينهي الفحص بحالة complete وفشل صريح بدل بقائه pending للأبد.
class PeopleCollisionValidator {
  constructor(net, opts = {}) {
    this.net = net;
    this.gates = opts.gates || PEOPLE_GATES;
    this.findRoute = opts.findRoute || findPeopleGateRoute;
    this.validateRoute = opts.validateRoute || validatePeopleRoute;
    this.validateGate = opts.validateGate || validatePeopleGate;
    this.schedule = opts.schedule || (callback => setTimeout(callback, 0));
    this.onUpdate = opts.onUpdate || null;
    this.version = 0;
    this.gatesValid = false;
    this.routesValid = null;
    this.collisionOk = false;
    this.status = "pending";
    this.error = null;
  }
  _emit() { if (this.onUpdate) this.onUpdate(this); }
  _fail(version, error) {
    if (version !== this.version) return false;
    this.routesValid = false;
    this.collisionOk = false;
    this.status = "complete";
    this.error = String(error && error.message || error);
    this._emit();
    return true;
  }
  start(net = this.net) {
    const version = ++this.version;
    this.net = net;
    this.gatesValid = false;
    this.routesValid = null;
    this.collisionOk = false;
    this.status = "pending";
    this.error = null;
    this._emit();
    try {
      this.gatesValid = this.gates.every(gate => this.validateGate(net, gate));
    } catch (error) {
      this._fail(version, error);
      return version;
    }
    if (!this.gatesValid) {
      this.routesValid = false;
      this.collisionOk = false;
      this.status = "complete";
      this._emit();
      return version;
    }
    let fromIndex = 0;
    const batch = () => {
      if (version !== this.version) return;
      try {
        for (let i = fromIndex;
             i < Math.min(fromIndex + 4, this.gates.length); i++) {
          for (let j = 0; j < this.gates.length; j++) {
            if (i === j) continue;
            const route = this.findRoute(net, this.gates[i].id, this.gates[j].id);
            if (!route || !this.validateRoute(net, route)) {
              this.routesValid = false;
              this.collisionOk = false;
              this.status = "complete";
              this._emit();
              return;
            }
          }
        }
        fromIndex += 4;
        if (fromIndex >= this.gates.length) {
          this.routesValid = true;
          this.collisionOk = !!(this.gatesValid && this.routesValid);
          this.status = "complete";
          this._emit();
        } else {
          this.schedule(batch);
        }
      } catch (error) {
        this._fail(version, error);
      }
    };
    batch();
    return version;
  }
  invalidate(net) { return this.start(net); }
}

function nextPeopleTarget(person, opts = {}) {
  const schedule = PEOPLE_SCHEDULES[person.category] || [];
  if (!schedule.length) return null;
  for (let k = 1; k <= schedule.length; k++) {
    const idx = (person.scheduleIndex + k) % schedule.length;
    const gate = PEOPLE_GATE_BY_ID[schedule[idx]];
    if (!gate || gate.id === person.currentGate) continue;
    if (!gate.allowedPersonTypes.includes(person.category)) continue;
    if (!peopleGateEnabled(gate, opts)) continue;
    return { gateId: gate.id, scheduleIndex: idx };
  }
  return null;
}

function segLens(route) {
  const out = [];
  for (let i = 1; i < route.length; i++) out.push(dist(route[i - 1].point, route[i].point));
  return out;
}

// محاكاة حتمية للأشخاص: مسار كامل قبل المشي، حارة يمينية، منع
// تداخل أجسام 9×18 الموجّهة، وأولوية ثابتة عند التقاطعات والبوابات.
// لا عشوائية، ولا يسمح لأي أولوية بالمرور عبر جسم شخص آخر.
class PeopleGateSim {
  constructor(net, people, opts = {}) {
    this.net = net;
    this.opts = opts;
    this.time = 0;
    this.agents = people.slice(0, PEOPLE_MAX_TOTAL).map((p, i) => ({
      id: p.id || ("person_" + (i + 1)),
      category: p.category,
      priority: i,
      currentGate: p.startGate,
      targetGate: null,
      scheduleIndex: Number.isFinite(p.scheduleIndex) ? p.scheduleIndex : i % 3,
      route: null, seg: 0, segDist: 0, lens: [],
      active: false, state: "QUEUED", idleRemaining: (p.idleDelay || 0) + i * 1.7,
      speed: p.speed || 28,
      distanceTravelled: 0, completedTrips: 0,
      blockedById: null, blockedSeconds: 0, maxBlockedSeconds: 0,
      yieldCooldown: 0, yieldWaitRemaining: 0,
      pos: PEOPLE_GATE_BY_ID[p.startGate] ? PEOPLE_GATE_BY_ID[p.startGate].entryPoint.slice() : [0, 0],
      centerPos: PEOPLE_GATE_BY_ID[p.startGate] ? PEOPLE_GATE_BY_ID[p.startGate].entryPoint.slice() : [0, 0],
      insideGate: p.startGate || null,
      entryPos: PEOPLE_GATE_BY_ID[p.startGate] ? PEOPLE_GATE_BY_ID[p.startGate].entryPoint.slice() : [0, 0],
      exitPos: PEOPLE_GATE_BY_ID[p.startGate] ? PEOPLE_GATE_BY_ID[p.startGate].exitPoint.slice() : [0, 0],
      pendingTargetGate: null, pendingRoute: null, pendingRouteKey: null,
      queueSince: 0, queueReadyAt: 0, queueWaitSeconds: 0, maxQueueWaitSeconds: 0,
      lastQueueWaitSeconds: 0, activationSkips: 0,
      offsetVec: [0, 0], heading: 0, moving: false, waitReason: null,
      meetingRemaining: 0, meetingPartnerId: null, meetingCenter: null, meetingRadiusPx: 0,
      adult: true,
      weaponVisible: p.category === "mercenaries",
    }));
    // مؤشران منفصلان المعنى: current لأقل مسافة مراكز في آخر إطار
    // فقط، وever لأقل مسافة تاريخية منذ إنشاء المحاكاة. الاسم القديم
    // minCenterGapPx محفوظ كمرادف للمؤشر الحالي لا التاريخي.
    this.currentMinCenterGapPx = Infinity;
    this.minCenterGapEverPx = Infinity;
    this.minCenterGapPx = Infinity;
    this.zones = new Map();
    this.externalWaitIds = new Set();
    this.activationQueue = this.agents.map(agent => agent.id);
    this._promoteQueued();
    for (const agent of this.agents)
      if (!agent.active) agent.waitReason = "activation-queue";
  }
  activeCount() { return this.agents.filter(agent => agent.active).length; }
  _pendingRouteKey(agent) {
    const locked = this.opts.lockedBuildingIds
      ? [...this.opts.lockedBuildingIds].sort().join(",") : "";
    const unlocked = this.opts.unlockedBuildingIds
      ? [...this.opts.unlockedBuildingIds].sort().join(",") : "";
    return [agent.currentGate, agent.scheduleIndex, this.opts.level || "",
      locked, unlocked].join("|");
  }
  _activationPlan(agent) {
    const gate = PEOPLE_GATE_BY_ID[agent.currentGate];
    if (!gate) return null;
    const exitPos = gate.exitPoint.slice();
    const key = this._pendingRouteKey(agent);
    if (agent.pendingRouteKey !== key) {
      agent.pendingRouteKey = key;
      agent.pendingTargetGate = null;
      agent.pendingRoute = null;
      const next = nextPeopleTarget(agent, this.opts);
      if (next) {
        const route = findPeopleGateRoute(this.net, agent.currentGate, next.gateId);
        if (route && validatePeopleRoute(this.net, route)) {
          agent.pendingTargetGate = next.gateId;
          agent.pendingRoute = route;
        }
      }
    }
    if (agent.pendingRoute) {
      const lens = segLens(agent.pendingRoute);
      const total = lens.reduce((sum, len) => sum + len, 0);
      const firstAdvance = Math.min(PEOPLE_EXIT_FIRST_STEP_PX, total);
      // وضعية الخروج الأولى على المسار نفسه بعد أول خطوة قصيرة، لا
      // نقطة الوقوف عند البوابة فقط.
      let seg = 0, segDist = firstAdvance;
      while (seg < lens.length && segDist >= lens[seg]) {
        segDist -= lens[seg]; seg++;
      }
      if (seg >= lens.length) { seg = lens.length - 1; segDist = lens[seg]; }
      const firstPose = peopleRoutePoseAt(agent.pendingRoute, lens, seg, segDist);
      const exitHeading = peopleRoutePoseAt(agent.pendingRoute, lens, 0, 0).heading;
      return {
        gate, exitPos, heading: exitHeading,
        targetGate: agent.pendingTargetGate, route: agent.pendingRoute,
        lens, firstPose,
      };
    }
    // لا وجهة مفتوحة حاليًا: خروج آمن للانتظار Idle عند البوابة فقط.
    for (const heading of [agent.heading, 0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      if (peopleBodyInsideRoad(this.net, exitPos, heading))
        return { gate, exitPos, heading, targetGate: null, route: null,
          lens: [], firstPose: null };
    }
    return null;
  }
  _activationHeading(agent) {
    const plan = this._activationPlan(agent);
    return plan && this._activationPlanSafe(agent, plan) ? plan.heading : null;
  }
  _activationPlanSafe(agent, plan) {
    if (!peopleBodyInsideRoad(this.net, plan.exitPos, plan.heading)) return false;
    for (const other of this.agents) {
      if (other === agent || !other.active) continue;
      if (peopleBodiesOverlap(plan.exitPos, plan.heading, other.pos, other.heading))
        return false;
    }
    if (this._meetingBlocker(agent, plan.exitPos)) return false;
    if (!plan.firstPose) return true;
    // فحص ممسوح كامل الجسم من موضع الخروج واتجاهه إلى وضعية أول
    // خطوة على المسار، شاملًا التداخل وحجز اللقاء والتقاطع.
    return !this._candidateBlocker(
      agent, plan.firstPose.pos, plan.firstPose.heading,
      { startPos: plan.exitPos, startHeading: plan.heading, route: plan.route });
  }
  _canActivate(agent) {
    if (agent.active || this.time < agent.queueReadyAt) return false;
    const plan = this._activationPlan(agent);
    return !!plan && this._activationPlanSafe(agent, plan);
  }
  _queueAged(agent) {
    return agent.queueWaitSeconds >= PEOPLE_QUEUE_AGING_SECONDS ||
      agent.activationSkips >= PEOPLE_QUEUE_MAX_SKIPS;
  }
  _promoteQueued() {
    let promoted = 0;
    while (this.activeCount() < PEOPLE_MAX_ACTIVE && this.activationQueue.length) {
      const head = this.agents.find(candidate =>
        candidate.id === this.activationQueue[0]);
      // بعد حد العدالة لا يتجاوز أحد رأس الطابور؛ يُحجز المكان
      // الشاغر له حتى يتاح خروجه، فلا يتأخر بلا حد.
      const candidates = head && this._queueAged(head)
        ? [head]
        : this.activationQueue.map(id =>
            this.agents.find(candidate => candidate.id === id)).filter(Boolean);
      const agent = candidates.find(candidate => this._canActivate(candidate));
      if (!agent) break;
      const index = this.activationQueue.indexOf(agent.id);
      for (let i = 0; i < index; i++) {
        const skipped = this.agents.find(candidate =>
          candidate.id === this.activationQueue[i]);
        if (skipped) skipped.activationSkips++;
      }
      this.activationQueue.splice(index, 1);
      const plan = this._activationPlan(agent);
      agent.pos = plan.exitPos.slice();
      agent.centerPos = plan.gate.point.slice();
      agent.exitPos = plan.exitPos.slice();
      agent.entryPos = plan.gate.entryPoint.slice();
      agent.insideGate = null;
      agent.heading = plan.heading;
      agent.active = true;
      agent.state = agent.route ? "WALKING" : "IDLE";
      agent.waitReason = null;
      agent.lastQueueWaitSeconds = agent.queueWaitSeconds;
      agent.maxQueueWaitSeconds = Math.max(
        agent.maxQueueWaitSeconds, agent.queueWaitSeconds);
      agent.queueWaitSeconds = 0;
      agent.activationSkips = 0;
      promoted++;
    }
    return promoted;
  }
  _deactivate(agent) {
    if (!agent.active) return;
    const gate = PEOPLE_GATE_BY_ID[agent.currentGate];
    agent.active = false;
    agent.state = "QUEUED";
    agent.moving = false;
    agent.route = null; agent.targetGate = null;
    agent.pendingTargetGate = null; agent.pendingRoute = null;
    agent.pendingRouteKey = null;
    agent.blockedById = null; agent.blockedSeconds = 0;
    agent.yieldWaitRemaining = 0;
    agent.waitReason = "activation-queue";
    agent.meetingRemaining = 0; agent.meetingPartnerId = null;
    agent.meetingCenter = null; agent.meetingRadiusPx = 0;
    if (gate) {
      // دخول فعلي لموضع انتظار البوابة المعتمد، لا البقاء في آخر
      // موضع على الطريق مخفيًا فقط.
      agent.insideGate = gate.id;
      agent.entryPos = gate.entryPoint.slice();
      agent.exitPos = gate.exitPoint.slice();
      agent.pos = gate.entryPoint.slice();
      agent.centerPos = gate.point.slice();
      if (!peopleBodyInsideRoad(this.net, agent.pos, agent.heading)) {
        for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          if (peopleBodyInsideRoad(this.net, agent.pos, heading)) {
            agent.heading = heading; break;
          }
        }
      }
    }
    agent.queueSince = this.time;
    // البقاء داخل المبنى مدة idleRemaining قبل إعادة الخروج، حتى
    // يتحرر مكان النشاط فعليًا لمنتظر آخر بدل إعادة تفعيل فورية.
    agent.queueReadyAt = this.time + Math.max(0, agent.idleRemaining || 0);
    agent.queueWaitSeconds = 0;
    agent.activationSkips = 0;
    for (const [key, owner] of this.zones)
      if (owner === agent.id) this.zones.delete(key);
    if (!this.activationQueue.includes(agent.id)) this.activationQueue.push(agent.id);
  }
  setOpts(opts) { this.opts = opts || {}; }
  startMeeting(idA, idB, duration = 2.4) {
    const a = this.agents.find(x => x.id === idA), b = this.agents.find(x => x.id === idB);
    if (!a || !b || a === b || !a.active || !b.active ||
        a.meetingRemaining > 0 || b.meetingRemaining > 0) return false;
    // لا يبدأ لقاء فوق تداخل قائم أو بجسم خارج الأسفلت؛ يبقى الشخصان
    // في نظام الحركة العادي حتى ينفصلا بأمان بدل تثبيت وضع خاطئ.
    if (peopleBodiesOverlap(a.pos, a.heading, b.pos, b.heading)) return false;
    if (!peopleBodyInsideRoad(this.net, a.pos, a.heading) ||
        !peopleBodyInsideRoad(this.net, b.pos, b.heading)) return false;
    const center = [(a.pos[0] + b.pos[0]) / 2, (a.pos[1] + b.pos[1]) / 2];
    // الحجز يكفي نصف المسافة بين الشريكين + طول جسم القادم كاملًا
    // وفجوة الأمان، فلا يدخل ثالث حتى يلامس جسمه جسم أحد الشريكين.
    const radius = Math.max(32, dist(a.pos, b.pos) / 2 +
      PEOPLE_BODY_LENGTH_PX + PEOPLE_BODY_SAFETY_GAP_PX);
    for (const [agent, partner] of [[a, b], [b, a]]) {
      agent.state = "IDLE"; agent.moving = false; agent.waitReason = "meeting";
      agent.meetingRemaining = duration; agent.meetingPartnerId = partner.id;
      agent.meetingCenter = center.slice(); agent.meetingRadiusPx = radius;
    }
    return true;
  }
  _meetingBlocker(agent, candidatePos) {
    for (const other of this.agents) {
      if (other === agent || !other.active || other.meetingRemaining <= 0 || !other.meetingCenter) continue;
      if (other.meetingPartnerId === agent.id) continue;
      if (dist(candidatePos, other.meetingCenter) < other.meetingRadiusPx) return other.id;
    }
    return null;
  }
  assign(agent) {
    if (!agent.active) return false;
    const next = nextPeopleTarget(agent, this.opts);
    if (!next) { agent.state = "IDLE"; agent.waitReason = "no-unlocked-target"; agent.idleRemaining = 5; return false; }
    const route = agent.pendingTargetGate === next.gateId && agent.pendingRoute
      ? agent.pendingRoute
      : findPeopleGateRoute(this.net, agent.currentGate, next.gateId);
    if (!route || !validatePeopleRoute(this.net, route)) {
      agent.state = "IDLE"; agent.waitReason = "no-valid-route"; agent.idleRemaining = 5; return false;
    }
    agent.scheduleIndex = next.scheduleIndex;
    agent.targetGate = next.gateId;
    agent.pendingTargetGate = null; agent.pendingRoute = null;
    agent.pendingRouteKey = null;
    agent.route = route; agent.lens = segLens(route);
    agent.seg = 0; agent.segDist = 0; agent.state = "WALKING";
    agent.waitReason = null; agent.blockedById = null; agent.blockedSeconds = 0;
    return true;
  }
  _posAt(agent, seg, segDist) {
    return peopleRoutePoseAt(agent.route, agent.lens, seg, segDist);
  }
  // موضع بعد التقدم advancePx على المسار الحالي. الوصول يكون عند
  // نهاية حارة المقطع الأخير، ثم ينقل _deactivate الشخصية إلى
  // entryPoint داخل المبنى. لا تعبر الشخصية جانبيًا إلى مركز البوابة
  // وهي ظاهرة، حتى لا تصطدم بمن يخرج أو يصل في الحارة المقابلة.
  _advancePosition(agent, advancePx) {
    let remaining = 0;
    for (let i = agent.seg; i < agent.lens.length; i++)
      remaining += agent.lens[i] - (i === agent.seg ? agent.segDist : 0);
    if (advancePx >= remaining) {
      const last = agent.lens.length - 1;
      const laneEnd = this._posAt(agent, last, agent.lens[last]);
      const gate = PEOPLE_GATE_BY_ID[agent.targetGate];
      return {
        seg: last, segDist: agent.lens[last], arrived: true,
        at: { ...laneEnd, center: gate ? gate.point.slice() : laneEnd.center },
      };
    }
    let seg = agent.seg, segDist = agent.segDist + advancePx;
    while (seg < agent.lens.length && segDist >= agent.lens[seg]) {
      segDist -= agent.lens[seg]; seg++;
    }
    if (seg >= agent.lens.length) {
      seg = agent.lens.length - 1; segDist = agent.lens[seg];
    }
    return { seg, segDist, arrived: false, at: this._posAt(agent, seg, segDist) };
  }
  _retreatPosition(agent, retreatPx) {
    let seg = agent.seg, segDist = agent.segDist - retreatPx;
    while (seg > 0 && segDist < 0) {
      seg--; segDist += agent.lens[seg];
    }
    segDist = Math.max(0, segDist);
    return { seg, segDist, arrived: false, at: this._posAt(agent, seg, segDist) };
  }
  // فحص ممسوح من الوضع الحالي إلى المرشح كل 2px على الأكثر، حتى لا
  // يقفز الجسم فوق شخص أو خارج الأسفلت بين إطارين. يشمل كامل الجسم
  // فوق الأسفلت، وتداخل الأجسام الموجّهة، وحجز مساحة اللقاء.
  _candidateBlocker(agent, candidatePos, candidateHeading, opts = {}) {
    const startPos = opts.startPos || agent.pos;
    const startHeading = Number.isFinite(opts.startHeading)
      ? opts.startHeading : agent.heading;
    const travelPx = dist(startPos, candidatePos);
    const steps = Math.max(1, Math.ceil(travelPx / 2));
    let headingDelta = candidateHeading - startHeading;
    while (headingDelta > Math.PI) headingDelta -= Math.PI * 2;
    while (headingDelta < -Math.PI) headingDelta += Math.PI * 2;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const pos = [
        startPos[0] + (candidatePos[0] - startPos[0]) * t,
        startPos[1] + (candidatePos[1] - startPos[1]) * t,
      ];
      const heading = startHeading + headingDelta * t;
      if (!peopleBodyInsideRoad(this.net, pos, heading))
        return { reason: "body-off-asphalt", blockedById: null };
      const meetingBlocker = this._meetingBlocker(agent, pos);
      if (meetingBlocker)
        return { reason: "meeting-reservation", blockedById: meetingBlocker };
      const zoneBlocker = this._zoneBlocker(agent, pos, { route: opts.route, currentPos: startPos });
      if (zoneBlocker)
        return { reason: "intersection-reservation", blockedById: zoneBlocker };
      for (const other of this.agents) {
        if (other === agent || !other.active) continue;
        const safetyGapPx = Number.isFinite(opts.safetyGapPx)
          ? opts.safetyGapPx : PEOPLE_BODY_SAFETY_GAP_PX;
        if (!peopleBodiesOverlap(pos, heading, other.pos, other.heading,
            safetyGapPx)) continue;
        // إن كان الجسمان داخل فجوة الأمان أصلًا دون تداخل فعلي،
        // اسمح فقط بحركة لا تقترب أكثر؛ بهذا يستطيع التراجع أن
        // يبدأ الابتعاد بدل أن تحبسه الفجوة نفسها.
        const separating = safetyGapPx > 0 &&
          peopleBodiesOverlap(startPos, startHeading, other.pos, other.heading,
            safetyGapPx) &&
          !peopleBodiesOverlap(startPos, startHeading, other.pos, other.heading, 0) &&
          !peopleBodiesOverlap(pos, heading, other.pos, other.heading, 0) &&
          dist(pos, other.pos) >= dist(startPos, other.pos) - 1e-9;
        if (!separating)
          return { reason: "collision-avoidance", blockedById: other.id };
      }
    }
    return null;
  }
  // دوران تدريجي في المكان عند بدء مسار باتجاه مختلف كثيرًا، بدل
  // تدوير الجسم 9×18 أثناء قفزة جانبية إلى الحارة فيخرج عن الأسفلت.
  _tryTurnInPlace(agent, desiredHeading, dt) {
    let delta = desiredHeading - agent.heading;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    if (Math.abs(delta) < 0.01) return false;
    const turn = Math.max(-3 * dt, Math.min(3 * dt, delta));
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.05));
    for (let s = 1; s <= steps; s++) {
      const heading = agent.heading + turn * s / steps;
      if (!peopleBodyInsideRoad(this.net, agent.pos, heading)) return false;
      if (this._meetingBlocker(agent, agent.pos)) return false;
      if (this._zoneBlocker(agent, agent.pos, { turning: true })) return false;
      for (const other of this.agents) {
        if (other === agent || !other.active) continue;
        if (peopleBodiesOverlap(agent.pos, heading, other.pos, other.heading))
          return false;
      }
    }
    agent.heading += turn;
    agent.moving = true;
    this._clearWait(agent);
    agent.waitReason = "turning";
    return true;
  }
  _recordWait(agent, dt, reason, blockedById) {
    // الانتظار المتصل لا يتصفر لمجرد تغير الشخص الحاجب؛ وإلا تختبئ
    // سلاسل الجمود الطويلة خلف تناوب أسباب الانتظار.
    agent.waitReason = reason;
    agent.blockedById = blockedById;
    agent.blockedSeconds += dt;
    agent.maxBlockedSeconds = Math.max(agent.maxBlockedSeconds, agent.blockedSeconds);
  }
  _clearWait(agent) {
    agent.waitReason = null;
    agent.blockedById = null;
    agent.blockedSeconds = 0;
  }
  // فك جمود متبادل أو سلسلة انتظار طويلة: يتراجع صاحب الأولوية الأدنى
  // على مساره نفسه إن كان التراجع آمنًا بالكامل، بدل بقاء الجميع واقفين
  // أو السماح لأي شخص بالمرور عبر جسم آخر.
  _tryYieldRetreat(agent, dt) {
    if (!agent.route || agent.yieldCooldown > 0) return false;
    const blocker = this.agents.find(other => other.id === agent.blockedById);
    if (!blocker) return false;
    const mutual = blocker.blockedById === agent.id;
    const canRetreat = agent.seg > 0 || agent.segDist > 0;
    const blockerCanRetreat = !!blocker.route &&
      (blocker.seg > 0 || blocker.segDist > 0);
    // صاحب الأولوية الأدنى يتراجع عادة، لكن إن كان عند بداية مساره
    // ولا يستطيع التراجع، يتراجع الطرف الآخر بدل جمود الاثنين.
    const shouldYield = canRetreat && (mutual
      ? (!blockerCanRetreat || agent.priority > blocker.priority ||
         agent.blockedSeconds >= 3)
      : agent.blockedSeconds >= 8);
    if (!shouldYield) return false;
    const retreat = this._retreatPosition(agent, agent.speed * dt);
    if (retreat.seg === agent.seg && Math.abs(retreat.segDist - agent.segDist) < 1e-9)
      return false;
    if (this._candidateBlocker(agent, retreat.at.pos, retreat.at.heading))
      return false;
    agent.seg = retreat.seg; agent.segDist = retreat.segDist;
    agent.pos = retreat.at.pos; agent.centerPos = retreat.at.center;
    agent.heading = retreat.at.heading;
    this._claimZone(agent, agent.pos);
    agent.moving = true; agent.yieldCooldown = 2;
    agent.yieldWaitRemaining = 1;
    this._clearWait(agent);
    agent.waitReason = "yielding-reverse";
    agent.blockedById = blocker.id;
    return true;
  }
  _zoneKey(point) { return point[0].toFixed(3) + "," + point[1].toFixed(3); }
  _releaseZones(agent) {
    for (const [key, owner] of this.zones)
      if (owner === agent.id) {
        const point = key.split(",").map(Number);
        if (dist(agent.pos, point) > 34 || agent.state !== "WALKING") this.zones.delete(key);
      }
  }
  // خط انتظار التقاطع 28px من نقطة الانعطاف: جسم المنتظر طوله 18px،
  // فتبقى مقدمته بعيدة عن مساحة دوران جسم يعبر التقاطع. القاعدة نفسها
  // للتقدم والتراجع والدوران: لا دخول أعمق إلى منطقة محجوزة أو مشغولة
  // لشخص آخر، بينما الخروج منها أو الابتعاد عن مركزها مسموح حتى لا
  // يُحبس شخص داخلها. الدوران في المكان لا يُسمح به داخل حجز غيره.
  _zoneBlocker(agent, candidatePos, opts = {}) {
    const route = opts.route || agent.route;
    if (!route) return null;
    for (let i = 1; i + 1 < route.length; i++) {
      const waypoint = route[i].point;
      const candidateDist = dist(candidatePos, waypoint);
      if (candidateDist > 28) continue;
      const owner = this.zones.get(this._zoneKey(waypoint));
      if (owner === agent.id) continue;
      const currentDist = dist(opts.currentPos || agent.pos, waypoint);
      const exiting = !opts.turning && currentDist <= 28 && candidateDist >= currentDist;
      if (owner) {
        if (!exiting) return owner;
        continue;
      }
      for (const other of this.agents) {
        if (other === agent || !other.active) continue;
        if (dist(other.pos, waypoint) <= 28 && !exiting) return other.id;
      }
    }
    return null;
  }
  _claimZone(agent, candidatePos) {
    if (!agent.route) return;
    for (let i = 1; i + 1 < agent.route.length; i++) {
      const waypoint = agent.route[i].point;
      if (dist(candidatePos, waypoint) > 28) continue;
      const key = this._zoneKey(waypoint);
      if (this.zones.has(key)) continue;
      const occupied = this.agents.some(other => other !== agent && other.active &&
        dist(other.pos, waypoint) <= 28);
      if (!occupied) this.zones.set(key, agent.id);
    }
  }
  step(dt) {
    if (!(dt > 0)) return;
    this.time += dt;
    for (const agent of this.agents) {
      if (!agent.active) {
        agent.queueWaitSeconds += dt;
        agent.maxQueueWaitSeconds = Math.max(
          agent.maxQueueWaitSeconds, agent.queueWaitSeconds);
      }
    }
    this._promoteQueued();
    // ترتيب أولوية ثابت كل إطار، لكن الأولوية لا تسمح أبدًا بتداخل
    // الأجسام؛ هي تحدد فقط من يتراجع عند جمود متبادل.
    for (const agent of this.agents) {
      agent.moving = false;
      if (!agent.active) {
        agent.state = "QUEUED"; agent.waitReason = "activation-queue";
        continue;
      }
      agent.yieldCooldown = Math.max(0, agent.yieldCooldown - dt);
      if (this.externalWaitIds.has(agent.id)) {
        agent.waitReason = "vehicle-near"; agent.blockedById = null;
        continue;
      }
      if (agent.meetingRemaining > 0) {
        agent.meetingRemaining -= dt; agent.state = "IDLE"; agent.moving = false;
        if (agent.meetingRemaining <= 0) {
          agent.meetingRemaining = 0; agent.meetingPartnerId = null;
          agent.meetingCenter = null; agent.meetingRadiusPx = 0;
          this._clearWait(agent);
          agent.state = agent.route ? "WALKING" : "IDLE";
          if (!agent.route) agent.idleRemaining = 0;
        }
        continue;
      }
      if (agent.state === "IDLE") {
        agent.idleRemaining -= dt;
        if (agent.idleRemaining <= 0) this.assign(agent);
        continue;
      }
      if (!agent.route || agent.seg >= agent.lens.length) {
        agent.currentGate = agent.targetGate || agent.currentGate;
        agent.route = null; agent.targetGate = null;
        agent.state = "IDLE"; agent.idleRemaining = 3 + agent.priority * 0.7;
        this._clearWait(agent);
        continue;
      }
      if (agent.yieldWaitRemaining > 0) {
        agent.yieldWaitRemaining -= dt;
        const blocker = this.agents.find(other => other.id === agent.blockedById);
        if (!blocker || blocker.blockedById !== agent.id ||
            dist(agent.pos, blocker.pos) > 48)
          agent.yieldWaitRemaining = 0;
        if (agent.yieldWaitRemaining > 0) {
          agent.waitReason = "yielding";
          continue;
        }
        this._clearWait(agent);
      }
      if (this._tryYieldRetreat(agent, dt)) continue;
      const advance = agent.speed * dt;
      if (agent.seg === 0 && agent.segDist === 0) {
        const desired = this._advancePosition(agent, advance).at.heading;
        let delta = desired - agent.heading;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        if (Math.abs(delta) > 0.35 && this._tryTurnInPlace(agent, desired, dt))
          continue;
      }
      let accepted = null, acceptedAdvance = 0, firstBlocker = null;
      // تقدم جزئي آمن بدل الوقوف بعيدًا أو الاصطدام: يقترب الشخص
      // حتى حدود جسم من أمامه أو حجز التقاطع، ثم يكمل فور تحرره.
      for (const fraction of [1, 0.75, 0.5, 0.25, 0.125]) {
        const candidateAdvance = advance * fraction;
        const candidate = this._advancePosition(agent, candidateAdvance);
        const blocker = this._candidateBlocker(agent, candidate.at.pos, candidate.at.heading);
        if (!blocker) {
          accepted = candidate; acceptedAdvance = candidateAdvance; break;
        }
        if (!firstBlocker) firstBlocker = blocker;
      }
      if (!accepted && firstBlocker && firstBlocker.reason === "body-off-asphalt" &&
          this._tryTurnInPlace(agent, this._advancePosition(agent, advance).at.heading, dt))
        continue;
      if (!accepted) {
        const reason = firstBlocker && firstBlocker.reason === "collision-avoidance" &&
          agent.targetGate && dist(agent.pos, PEOPLE_GATE_BY_ID[agent.targetGate].point) <= 32
          ? "gate-queue" : (firstBlocker ? firstBlocker.reason : "collision-avoidance");
        this._recordWait(agent, dt, reason, firstBlocker ? firstBlocker.blockedById : null);
        // ازدحام بوابات متقاربة: من لم يغادر بوابته بعد يعود للانتظار
        // داخل المبنى وآخر الطابور بدل حبس سلسلة كاملة عند المدخل.
        if (agent.seg === 0 && agent.segDist === 0 && agent.blockedSeconds >= 4) {
          agent.idleRemaining = Math.max(agent.idleRemaining, 2);
          this._deactivate(agent);
          this._promoteQueued();
        }
        continue;
      }
      this._claimZone(agent, accepted.at.pos);
      agent.seg = accepted.seg; agent.segDist = accepted.segDist;
      agent.pos = accepted.at.pos; agent.centerPos = accepted.at.center;
      agent.heading = accepted.at.heading;
      agent.distanceTravelled += acceptedAdvance;
      agent.moving = true;
      this._clearWait(agent);
      if (accepted.arrived) {
        const gate = PEOPLE_GATE_BY_ID[agent.targetGate];
        agent.centerPos = gate.point.slice();
        agent.currentGate = agent.targetGate; agent.targetGate = null;
        agent.route = null;
        agent.idleRemaining = 3 + agent.priority * 0.7;
        agent.completedTrips++;
        // تحرير مكان النشاط فور دخول المبنى عند البوابة، والعودة إلى
        // آخر طابور التفعيل؛ فيدخل المنتظر التالي بدل بقاء 12 نشطين.
        this._deactivate(agent);
      }
    }
    for (const agent of this.agents) this._releaseZones(agent);
    this._promoteQueued();
    this.currentMinCenterGapPx = Infinity;
    const activeAgents = this.agents.filter(agent => agent.active);
    for (let i = 0; i < activeAgents.length; i++)
      for (let j = i + 1; j < activeAgents.length; j++)
        this.currentMinCenterGapPx = Math.min(
          this.currentMinCenterGapPx, dist(activeAgents[i].pos, activeAgents[j].pos));
    this.minCenterGapEverPx = Math.min(this.minCenterGapEverPx, this.currentMinCenterGapPx);
    this.minCenterGapPx = this.currentMinCenterGapPx;
  }
}

// واجهة RoadSystem: isRoad / validatePath / getRoadPath
function createRoadSystem(net) {
  return {
    roadMask: function (x, y) { return roadMaskAt(net, x, y); },
    isRoad: function (x, y) { return isRoad(net, x, y); },
    validatePath: function (path, vehicle) {
      return validatePath(net, path, vehicle || VEHICLE_CONFIG.bike);
    },
    getRoadPath: function (from, to, vehicle) {
      return getRoadPath(net, from, to, vehicle || VEHICLE_CONFIG.bike);
    },
  };
}

var ROAD_DATA={"map_size":[1152,2048],"segments":[{"a":[8.4,4.2],"b":[8.4,15.6],"width":6.9,"mean_score":0.534,"coverage":0.783,"valid":true,"false_vertical_road":false},{"a":[8.4,26.2],"b":[8.4,38.3],"width":6.9,"mean_score":0.243,"coverage":0.347,"valid":true,"false_vertical_road":false},{"a":[8.4,38.3],"b":[8.4,50.4],"width":6.9,"mean_score":0.43,"coverage":0.592,"valid":true,"false_vertical_road":false},{"a":[8.4,50.4],"b":[8.4,62.0],"width":6.9,"mean_score":0.222,"coverage":0.319,"valid":true,"false_vertical_road":false},{"a":[8.4,73.8],"b":[8.4,87.4],"width":6.9,"mean_score":0.585,"coverage":0.782,"valid":true,"false_vertical_road":false},{"a":[8.4,87.4],"b":[8.4,96.8],"width":6.9,"mean_score":0.531,"coverage":0.737,"valid":true,"false_vertical_road":false},{"a":[32.1,4.2],"b":[32.1,15.6],"width":3.0,"mean_score":0.441,"coverage":0.63,"valid":true,"false_vertical_road":false},{"a":[32.1,26.2],"b":[32.1,38.3],"width":3.0,"mean_score":0.425,"coverage":0.653,"valid":true,"false_vertical_road":false},{"a":[32.1,38.3],"b":[32.1,50.4],"width":3.0,"mean_score":0.565,"coverage":0.796,"valid":true,"false_vertical_road":false},{"a":[32.1,50.4],"b":[32.1,62.0],"width":3.0,"mean_score":0.711,"coverage":0.979,"valid":true,"false_vertical_road":false},{"a":[32.1,62.0],"b":[32.1,73.8],"width":3.0,"mean_score":0.662,"coverage":0.917,"valid":true,"false_vertical_road":false},{"a":[32.1,73.8],"b":[32.1,87.4],"width":3.0,"mean_score":0.415,"coverage":0.582,"valid":true,"false_vertical_road":false},{"a":[32.1,87.4],"b":[32.1,96.8],"width":3.0,"mean_score":0.507,"coverage":0.711,"valid":true,"false_vertical_road":false},{"a":[66.5,4.2],"b":[66.5,15.6],"width":3.6,"mean_score":0.523,"coverage":0.739,"valid":true,"false_vertical_road":false},{"a":[66.5,15.6],"b":[66.5,26.2],"width":3.6,"mean_score":0.429,"coverage":0.628,"valid":true,"false_vertical_road":false},{"a":[66.5,38.3],"b":[66.5,50.4],"width":3.6,"mean_score":0.372,"coverage":0.531,"valid":true,"false_vertical_road":false},{"a":[66.5,50.4],"b":[66.5,62.0],"width":3.6,"mean_score":0.385,"coverage":0.532,"valid":true,"false_vertical_road":false},{"a":[66.5,62.0],"b":[66.5,73.8],"width":3.6,"mean_score":0.449,"coverage":0.625,"valid":true,"false_vertical_road":false},{"a":[66.5,87.4],"b":[66.5,96.8],"width":3.6,"mean_score":0.482,"coverage":0.684,"valid":true,"false_vertical_road":false},{"a":[94.8,4.2],"b":[94.8,15.6],"width":7.1,"mean_score":0.201,"coverage":0.326,"valid":true,"false_vertical_road":false},{"a":[94.8,26.2],"b":[94.8,38.3],"width":7.1,"mean_score":0.411,"coverage":0.633,"valid":true,"false_vertical_road":false},{"a":[94.8,38.3],"b":[94.8,50.4],"width":7.1,"mean_score":0.263,"coverage":0.327,"valid":true,"false_vertical_road":false},{"a":[94.8,50.4],"b":[94.8,62.0],"width":7.1,"mean_score":0.393,"coverage":0.553,"valid":true,"false_vertical_road":false},{"a":[94.8,62.0],"b":[94.8,73.8],"width":7.1,"mean_score":0.573,"coverage":0.833,"valid":true,"false_vertical_road":false},{"a":[94.8,73.8],"b":[94.8,87.4],"width":7.1,"mean_score":0.416,"coverage":0.6,"valid":true,"false_vertical_road":false},{"a":[94.8,87.4],"b":[94.8,96.8],"width":7.1,"mean_score":0.562,"coverage":0.737,"valid":true,"false_vertical_road":false},{"a":[8.4,4.2],"b":[32.1,4.2],"width":1.07,"mean_score":0.532,"coverage":0.821,"valid":true},{"a":[32.1,4.2],"b":[47.4,4.2],"width":1.07,"mean_score":0.71,"coverage":0.984,"valid":true},{"a":[47.4,4.2],"b":[66.5,4.2],"width":1.07,"mean_score":0.672,"coverage":0.909,"valid":true},{"a":[66.5,4.2],"b":[94.8,4.2],"width":1.07,"mean_score":0.577,"coverage":0.781,"valid":true},{"a":[8.4,15.6],"b":[32.1,15.6],"width":5.51,"mean_score":0.544,"coverage":0.737,"valid":true},{"a":[32.1,15.6],"b":[47.4,15.6],"width":5.51,"mean_score":0.536,"coverage":0.71,"valid":true},{"a":[47.4,15.6],"b":[66.5,15.6],"width":5.51,"mean_score":0.478,"coverage":0.623,"valid":true},{"a":[66.5,15.6],"b":[94.8,15.6],"width":5.51,"mean_score":0.406,"coverage":0.579,"valid":true},{"a":[8.4,26.2],"b":[32.1,26.2],"width":2.67,"mean_score":0.477,"coverage":0.642,"valid":true},{"a":[32.1,26.2],"b":[47.4,26.2],"width":2.67,"mean_score":0.543,"coverage":0.726,"valid":true},{"a":[47.4,26.2],"b":[66.5,26.2],"width":2.67,"mean_score":0.313,"coverage":0.442,"valid":true},{"a":[8.4,38.3],"b":[32.1,38.3],"width":2.13,"mean_score":0.552,"coverage":0.747,"valid":true},{"a":[32.1,38.3],"b":[47.4,38.3],"width":2.13,"mean_score":0.572,"coverage":0.806,"valid":true},{"a":[47.4,38.3],"b":[66.5,38.3],"width":2.13,"mean_score":0.274,"coverage":0.403,"valid":true},{"a":[66.5,38.3],"b":[94.8,38.3],"width":2.13,"mean_score":0.293,"coverage":0.43,"valid":true},{"a":[8.4,50.4],"b":[32.1,50.4],"width":3.38,"mean_score":0.478,"coverage":0.663,"valid":true},{"a":[32.1,50.4],"b":[47.4,50.4],"width":3.38,"mean_score":0.555,"coverage":0.758,"valid":true},{"a":[47.4,50.4],"b":[66.5,50.4],"width":3.38,"mean_score":0.554,"coverage":0.766,"valid":true},{"a":[66.5,50.4],"b":[94.8,50.4],"width":3.38,"mean_score":0.539,"coverage":0.737,"valid":true},{"a":[8.4,62.0],"b":[32.1,62.0],"width":4.62,"mean_score":0.675,"coverage":0.853,"valid":true},{"a":[32.1,62.0],"b":[47.4,62.0],"width":4.62,"mean_score":0.569,"coverage":0.823,"valid":true},{"a":[47.4,62.0],"b":[66.5,62.0],"width":4.62,"mean_score":0.536,"coverage":0.792,"valid":true},{"a":[66.5,62.0],"b":[94.8,62.0],"width":4.62,"mean_score":0.539,"coverage":0.719,"valid":true},{"a":[8.4,73.8],"b":[32.1,73.8],"width":4.62,"mean_score":0.617,"coverage":0.811,"valid":true},{"a":[32.1,73.8],"b":[47.4,73.8],"width":4.62,"mean_score":0.764,"coverage":0.968,"valid":true},{"a":[47.4,73.8],"b":[66.5,73.8],"width":4.62,"mean_score":0.606,"coverage":0.896,"valid":true},{"a":[66.5,73.8],"b":[94.8,73.8],"width":4.62,"mean_score":0.611,"coverage":0.825,"valid":true},{"a":[8.4,87.4],"b":[32.1,87.4],"width":4.44,"mean_score":0.697,"coverage":0.937,"valid":true},{"a":[32.1,87.4],"b":[47.4,87.4],"width":4.44,"mean_score":0.743,"coverage":0.952,"valid":true},{"a":[47.4,87.4],"b":[66.5,87.4],"width":4.44,"mean_score":0.691,"coverage":0.896,"valid":true},{"a":[66.5,87.4],"b":[94.8,87.4],"width":4.44,"mean_score":0.596,"coverage":0.825,"valid":true},{"a":[8.4,96.8],"b":[32.1,96.8],"width":1.07,"mean_score":0.3,"coverage":0.421,"valid":true},{"a":[32.1,96.8],"b":[47.4,96.8],"width":1.07,"mean_score":0.373,"coverage":0.548,"valid":true},{"a":[47.4,96.8],"b":[66.5,96.8],"width":1.07,"mean_score":0.623,"coverage":0.896,"valid":true},{"a":[66.5,96.8],"b":[94.8,96.8],"width":1.07,"mean_score":0.324,"coverage":0.465,"valid":true}]};
// طبقة عرض المركبات: صور WebP حقيقية من أعلى، صغير جدًا على مقاس الخريطة،
// دوران مع اتجاه الشارع، rAF + Delta Time،
// دوريات حراسة قليلة ودراجات تتجول، ومركبات المهمة على نفس النظام.
var raf = typeof window !== 'undefined' && window.requestAnimationFrame ? window.requestAnimationFrame : function(){};
var roadNet = buildNetwork(ROAD_DATA);
var roadSystem = createRoadSystem(roadNet);
var patrolVehicles = [], missionVehicles = [], vehicleRaf = null, vehicleLast = 0;

var VEHICLE_SPRITES = {
  car: '/img/guard-car.webp?v=338',
  bike: '/img/bike-rider.webp?v=338'
};
function vehicleSprite(kind) {
  return '<img src="' + VEHICLE_SPRITES[kind === 'bike' ? 'bike' : 'car'] + '" alt="" draggable="false"'
    + ' style="width:100%;height:100%;display:block;object-fit:contain">';
}
function spawnVehicle(kind, from, to, delay) {
  var cfg = kind === 'bike' ? VEHICLE_CONFIG.bike : VEHICLE_CONFIG.car;
  var route = roadSystem.getRoadPath(from, to, cfg);
  if (!route) {
    if (window.console) console.error('DONDARO: لا مسار أسفلت صالح', kind, from, to);
    return null;
  }
  var layer = el('envoyLayer'); if (!layer) return null;
  var div = document.createElement('div');
  div.className = 'vehicle-unit';
  div.style.cssText = 'position:absolute;z-index:8;pointer-events:none;'
    + 'width:' + cfg.length + '%;aspect-ratio:' + (cfg.length / cfg.width)
    + ';transform:translate(-50%,-50%);filter:drop-shadow(0 2px 3px rgba(0,0,0,.8))';
  div.innerHTML = vehicleSprite(kind);
  layer.appendChild(div);
  return { kind: kind, sim: new VehicleSim(route, cfg, delay || 0), el: div, cfg: cfg };
}
function renderVehicle(v) {
  var p = v.sim.pos;
  // heading محسوب في فضاء بكسل الخريطة 1152×2048، وطبقة العرض
  // بنفس نسبة الأبعاد، فزاوية الشاشة هي heading نفسه.
  var deg = v.sim.heading * 180 / Math.PI;
  v.el.style.visibility = v.sim.delay > 0 ? 'hidden' : 'visible';
  v.el.style.left = p[0] + '%';
  v.el.style.top = p[1] + '%';
  v.el.style.transform = 'translate(-50%,-50%) rotate(' + deg + 'deg)';
}
function ensureVehicleLoop() {
  if (vehicleRaf !== null) return; // حلقة واحدة فقط مهما تعددت البدايات
  vehicleLast = performance.now();
  vehicleRaf = raf(vehicleLoop);
}
function vehicleLoop(now) {
  vehicleRaf = null; // هذا الإطار يُستهلك الآن؛ إعادة الجدولة في النهاية
  if (document.hidden) {
    vehicleLast = now;
    if (patrolVehicles.length || missionVehicles.length) vehicleRaf = raf(vehicleLoop);
    return;
  }
  var dt = Math.min(0.05, (now - vehicleLast) / 1000 || 0.016);
  vehicleLast = now;
  var all = patrolVehicles.concat(missionVehicles);
  all.forEach(function (v) { v.sim.step(dt, all.map(function (o) { return o.sim; })); renderVehicle(v); });
  // دورية وصلت: مسار جديد صالح أو إزالة بلا عشوائية فوق المباني
  patrolVehicles = patrolVehicles.filter(function (v) {
    if (!v.sim.done) return true;
    var route = null;
    for (var k = 0; k < PATROL_POINTS.length && !route; k++) {
      var dest = patrolDestination(v.kind);
      if (Math.abs(dest[0] - v.sim.pos[0]) < 1e-9 &&
          Math.abs(dest[1] - v.sim.pos[1]) < 1e-9) continue;
      route = roadSystem.getRoadPath(v.sim.pos, dest, v.cfg);
    }
    if (!route) { v.el.remove(); return false; }
    v.sim = new VehicleSim(route, v.cfg);
    return true;
  });
  missionVehicles = missionVehicles.filter(function (v) {
    if (v.sim.done) { setTimeout(function () { v.el.remove(); }, 800); return false; }
    return true;
  });
  // لا استمرار بلا داعٍ: الحلقة تقف لما ما يبقاش فيه مركبات
  if (patrolVehicles.length || missionVehicles.length) vehicleRaf = raf(vehicleLoop);
}
var PATROL_POINTS = [[8.4, 15.6], [94.8, 26.2], [32.1, 87.4], [66.5, 62.0], [32.1, 15.6], [8.4, 73.8]];
var patrolIdx = 0;
function patrolDestination() {
  patrolIdx = (patrolIdx + 1) % PATROL_POINTS.length;
  return PATROL_POINTS[patrolIdx];
}
function startPatrols() {
  // تكميل العدد الناقص فقط: لا تكرار عند إعادة النداء، ولا فقدان
  // دائم لو فشل ظهور مركبة مرة.
  var cars = patrolVehicles.filter(function (v) { return v.kind === 'car'; }).length;
  var bikes = patrolVehicles.filter(function (v) { return v.kind === 'bike'; }).length;
  var i;
  for (i = cars; i < VEHICLE_CONFIG.guardCars; i++) {
    var c = spawnVehicle('car', PATROL_POINTS[i % PATROL_POINTS.length],
                         PATROL_POINTS[(i + 3) % PATROL_POINTS.length], i * 1.6);
    if (c) patrolVehicles.push(c); else break;
  }
  for (i = bikes; i < VEHICLE_CONFIG.bikes; i++) {
    var b = spawnVehicle('bike', PATROL_POINTS[(i + 1) % PATROL_POINTS.length],
                         PATROL_POINTS[(i + 4) % PATROL_POINTS.length], 0.8 + i * 1.6);
    if (b) patrolVehicles.push(b); else break;
  }
  if (patrolVehicles.length) ensureVehicleLoop();
}
function startVehicleMission(buildingId) {
  // فشل العرض البصري لا يلغي المهمة المسجلة على السيرفر أصلًا:
  // dispatchMission أرسلها قبل نداء هذه الدالة، والسلوك مقصود
  // حتى لا تضيع مهمة ومكافأة بسبب مسار بصري.
  if (missionVehicles.some(function (v) { return v.buildingId === buildingId; }))
    return true; // نفس المهمة معروضة بالفعل: لا مركبات مكررة
  var origin = BUILDING_POLYGONS[buildingId];
  if (!origin) {
    alert('تعذر تحريك المركبات بصريًا: مبنى غير معروف. المهمة نفسها شغالة.');
    return false;
  }
  var outside = buildingId === 'mercenaries';
  var to = outside ? [94.8, 26.2] : [32.1, 87.4];
  var kind = buildingId === 'bikers' ? 'bike' : 'car';
  var count = kind === 'bike' ? VEHICLE_CONFIG.bikes : VEHICLE_CONFIG.guardCars;
  var spawned = 0;
  for (var i = 0; i < count; i++) {
    var v = spawnVehicle(kind, origin.center, to, i * 1.6); // انطلاق متدرج
    if (v) { v.buildingId = buildingId; missionVehicles.push(v); spawned++; }
  }
  if (!spawned) {
    alert('تعذر تحريك المركبات بصريًا: مفيش مسار أسفلت صالح للوجهة دي. المهمة نفسها شغالة.');
    return false;
  }
  ensureVehicleLoop();
  return true;
}

// توافق مع واجهة النظام السابق (نفس الأسماء، فوق الشبكة المستخرجة)
var ASPHALT_SEGMENTS = ROAD_DATA.segments.map(function (s) {
  return [s.a[0], s.a[1], s.b[0], s.b[1]];
});
var STREET_X = [8.4, 32.1, 66.5, 94.8]; // بلا x=47.4: ليس شارعًا رأسيًا
var STREET_Y = [4.2, 15.6, 26.2, 38.3, 50.4, 62.0, 73.8, 87.4, 96.8];
function pointOnAsphalt(p) {
  return Array.isArray(p) && roadSystem.isRoad(p[0], p[1]);
}
function streetGate(point, exceptId) {
  if (!Array.isArray(point) || !isFinite(point[0]) || !isFinite(point[1])) return null;
  if (pointOnAsphalt(point)) return [point[0], point[1]];
  if (!exceptId || !BUILDING_POLYGONS[exceptId]) return null;
  var near = nearestRoadPoint(roadNet, point, 161, VEHICLE_CONFIG.bike);
  return near ? near.point : null;
}
function streetRoute(fromId, to) {
  if (!ASPHALT_SEGMENTS.length) return null;
  var origin = BUILDING_POLYGONS[fromId];
  if (!origin || !Array.isArray(to) || !isFinite(to[0]) || !isFinite(to[1])) return null;
  if (to[0] < 0 || to[0] > 100 || to[1] < 0 || to[1] > 100) return null;
  var destNear = nearestRoadPoint(roadNet, to, 161, VEHICLE_CONFIG.bike);
  if (!destNear || destNear.dist > 11.52) return null; // وجهة جوه مبنى (>1% عرض بالبكسل): مرفوضة
  var route = roadSystem.getRoadPath(origin.center, to, VEHICLE_CONFIG.bike);
  return route ? route.map(function (s) { return s.point; }) : null;
}
function validateStreetRoute(route, from, to, exceptId) {
  if (!Array.isArray(route) || route.length < 2) return false;
  var gate = streetGate(from, exceptId);
  if (!gate) return false;
  var same = function (p, q) {
    return Array.isArray(p) && Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9;
  };
  if (!same(route[0], gate)) return false;
  var destNear = nearestRoadPoint(roadNet, to, 161, VEHICLE_CONFIG.bike);
  if (!destNear || !same(route[route.length - 1], destNear.point)) return false;
  for (var i = 1; i < route.length; i++) {
    if (Math.abs(route[i][0] - route[i - 1][0]) > 1e-9 &&
        Math.abs(route[i][1] - route[i - 1][1]) > 1e-9) return false;
  }
  return roadSystem.validatePath(route, VEHICLE_CONFIG.bike);
}

/* /VEHICLES-CORE */
async function dispatchMission(id){
 var j=await act('/api/dispatch',{building:id},'train');
 if(j){closePanels();startVehicleMission(id);}
}
async function claimDispatch(){
 var j=await act('/api/dispatch-claim',{},'collect');
 if(j){var d=j.dialogue||{};showResultScreen(d.from||'نتيجة المهمة',d.reply||j.message,d.effects||{},j.message,{type:'map'});}
}
async function payBribe(){
 if(!moneyCheck(1500,'الرشوة'))return;
 var j=await act('/api/bribe',{},'collect');
 if(j)fillBuilding('police');
}
function trainSelection(){
 var units={},total=0,count=0;
 document.querySelectorAll('#unitRows input').forEach(function(inp){
  var n=Math.max(0,Math.min(100,Math.floor(+inp.value||0)));
  if(n>0){units[inp.getAttribute('data-unit')]=n;total+=n*(+inp.getAttribute('data-cost'));count+=n}
 });
 return {units:units,total:total,count:count};
}
function updateTrainTotal(){
 var sel=trainSelection();
 el('trainTotal').textContent=sel.count
  ? 'الإجمالي: '+sel.count+' فرد بتكلفة '+sel.total.toLocaleString('en-US')+' 💵 (فلوسك '+player.money.toLocaleString('en-US')+')'
  : 'اكتب العدد قدام كل نوع عاوز تدربه، وبعدين دوس بدء التدريب مرة واحدة';
 el('bTrain').disabled=!sel.count;
 el('bTrain').textContent=sel.count?'▶️ بدء التدريب بـ '+sel.total.toLocaleString('en-US')+' 💵':'▶️ بدء التدريب';
}
async function startTraining(){
 var sel=trainSelection();
 if(!sel.count){setMsg('اكتب عدد واحد على الأقل قدام أي نوع',true);return}
 if(!moneyCheck(sel.total,'التدريب'))return;
 var j=await act('/api/train',{building:currentBuilding,units:sel.units},'train');
 if(j)fillBuilding(currentBuilding);
}
/* طلبات التوظيف: متقدم جديد كل فترة، كارت بالاسم والجنسية والصفات،
   وقرار قبول/رفض محفوظ على السيرفر وله نتيجة في الهيبة والولاء. */
function renderApplicants(b){
 var box=el('bApplicants');if(!box)return;
 if(!b||!b.open){box.innerHTML='';return}
 var apps=b.applicants||[];
 if(!apps.length){box.innerHTML='';return}
 box.innerHTML='<div class="info-line"><b>📝 طلبات التوظيف</b> — متقدم جديد كل فترة، والقرار قرارك يا زعيم</div>'
  +apps.map(function(a){
   if(!a.pending){
    return '<div class="applicant-card"><div class="info-line">وظيفة <b>'+esc(a.title)+'</b> — عندك '+a.hired+' من '+esc(a.label)
     +'<br>المتقدم اللي بعده بعد '+Math.max(1,Math.ceil(a.next_in_seconds/60))+' دقيقة.</div></div>';
   }
   var p=a.pending;
   return '<div class="applicant-card"><div class="char-row">'
    +'<div class="char-face" style="'+faceStyle(p.face)+'"></div>'
    +'<div class="char-say"><div class="char-name">'+esc(p.name)+' <small>'+esc(p.nationality)+'</small></div>'
    +'<div class="speech">مقدم على وظيفة <b>'+esc(a.title)+'</b></div>'
    +'<div class="info-line">المهارة '+p.skill+' • الولاء '+p.loyalty+' • مرتب التعيين '+p.cost.toLocaleString('en-US')+' 💵 • عندك '+a.hired+' من '+esc(a.label)+'</div>'
    +'</div></div>'
    +'<div class="applicant-actions">'
    +'<button class="gold-btn" type="button" onclick="decideApplicant(\\''+a.role+'\\',\\''+p.id+'\\',\\'accept\\')">✅ قبول</button>'
    +'<button class="ghost-btn" type="button" onclick="decideApplicant(\\''+a.role+'\\',\\''+p.id+'\\',\\'reject\\')">❌ رفض</button>'
    +'</div></div>';
  }).join('');
}
async function decideApplicant(role,applicantId,decision){
 var j=await act('/api/applicant',{role:role,applicant_id:applicantId,decision:decision},decision==='accept'?'collect':'scenario');
 if(j&&currentBuilding)fillBuilding(currentBuilding);
}
/* سيناريوهات */
var SC_FACES={'الزعيم دون أدريان':'don','دون أدريان':'don','روكو':'roco','فيكتور الذئب':'victor','الدكتورة صوفيا':'sofia','صوفيا':'sofia','كايرو':'cairo','أناستازيا':'anastasia','ميا':'anastasia','زيرو':'zero','فاليريا':'valeria','ماركو':'marco','فيفيان كروس':'vivian','فيفيان':'vivian','كلارا مينديز':'clara','كلارا':'clara','فيني':'fini','برونو كوستا':'bruno','برونو':'bruno','الشيف':'chef','الضابط دييجو':'diego','دييجو':'diego','القاضي فولكوف':'volkov','فولكوف':'volkov','المحامي أليخاندرو':'lawyer','المحامي':'lawyer','جوزيبي صاحب المحل':'giuseppe','جوزيبي':'giuseppe','دون سيلفانو':'silvano','سيلفانو':'silvano','المدام ريناتا':'renata','ريناتا':'renata','الحكيم':'wise','جابرييل':'gabriel','تاجر السلاح':'armsdealer'};
function scenarioFaceId(from){var name=String(from||'').trim();if(SC_FACES[name])return SC_FACES[name];var keys=Object.keys(SC_FACES);for(var i=0;i<keys.length;i++){if(name.indexOf(keys[i])>=0)return SC_FACES[keys[i]]}return 'wise'}
/* مكان صورة الحكيم الجديدة جاهز: محمد يختار من نماذج رجل كبير شيك
   خفيف الدقن، وبعد اعتماده تتحط هنا '/img/wise.webp?v=30' وتترفع. */
var WISE_FACE_IMG='/img/hero-wise-v342.webp?v=342';
function openScenario(){
 if(!player)return;
 pendingResult=null;resetDialogueChoice();dialogueReturn=captureDialogueReturn({type:'map'});
  var sc=player.scenario;
 el('scTitle').textContent='📜 '+(sc.title||'مهمة جديدة');
 el('scFace').setAttribute('style','background-image:url(/img/hero-'+scenarioFaceId(sc.from)+'-v342.webp?v=342);background-size:contain;background-repeat:no-repeat;background-position:center;background-color:#05051f');
 el('scFrom').textContent='رسالة من '+sc.from;
 el('scText').textContent=sc.text;el('scenarioLog').innerHTML='';
 el('scChoices').innerHTML=sc.choices.map(function(c,i){
  return '<button type="button" class="decision-btn'+(sc.choices.length%2&&i===sc.choices.length-1?' wide':'')+'" onclick="chooseScenario('+i+')">'+esc(c)+'</button>';
 }).join('');
 closePanelsSilent();el('scenarioOverlay').classList.add('open');resetPanelScroll('scenarioOverlay');syncPaused();sfx('scenario');
}
async function chooseScenario(i){
 if(dialogueBusy||pendingResult||dialogueChosen)return;
 var sc=player.scenario;var text=sc.choices[i];if(!lockDialogueChoices('scChoices'))return;dialogueBusy=true;hideMsg();
 var bossMsg=await typeSend('scenarioLog',text);
 var j=await act('/api/scenario',{choice:i},'scenario');
 if(j){
  var d=j.dialogue||{};
  /* رسالة الزعيم الكاملة تتكتب وتتبعت تلقائيًا لو مختلفة عن نص الزر */
  if(d.boss&&d.boss!==text)await retypeSend(bossMsg,d.boss);
  dialogueBusy=false;queueResult('scenarioLog','scChoices',d.from||sc.from,d.reply||j.message,d.effects,j.message);
 }else{
  dialogueBusy=false;appendDialogueError('scenarioLog');
 }
}
/* لوحات جانبية */
function setListBg(x,y){var p=document.querySelector('#listOverlay .panel');if(p){p.style.setProperty('--bgx',x+'%');p.style.setProperty('--bgy',y+'%')}}
var keepListScroll=false;
function captureItemAnchor(id){
 var box=el('listBody');if(!box)return null;
 var card=box.querySelector('[data-item-id="'+id+'"]');
 if(!card)return {scrollTop:box.scrollTop,itemId:id,offset:null};
 return {scrollTop:box.scrollTop,itemId:id,offset:card.getBoundingClientRect().top-box.getBoundingClientRect().top};
}
function restoreItemAnchor(anchor){
 var box=el('listBody');if(!box||!anchor)return;
 var apply=function(){
  var card=anchor.itemId?box.querySelector('[data-item-id="'+anchor.itemId+'"]'):null;
  if(card&&anchor.offset!=null){
   var delta=(card.getBoundingClientRect().top-box.getBoundingClientRect().top)-anchor.offset;
   box.scrollTop+=delta;
  }else if(anchor.scrollTop!=null)box.scrollTop=anchor.scrollTop;
 };
 apply();setTimeout(apply,0);setTimeout(apply,80);
}
function openList(title,body,actions,scene,keepScroll){
  var panel=document.querySelector('#listOverlay .panel');
 panel.style.width='';
 panel.classList.toggle('dialogue-panel',/chat-log|dlg-hero/.test(body||''));
 panel.classList.toggle('character-card-panel',/char-row|chars-grid|gang-grid|gang-head|applicant-card/.test(body||''));
 if(scene)panel.setAttribute('data-scene',scene);else panel.removeAttribute('data-scene');
 el('listTitle').textContent=title;
 var anchor=(keepScroll&&typeof keepScroll==='object')?keepScroll:(keepScroll?{scrollTop:el('listBody').scrollTop}:null);
 el('listBody').innerHTML=body;
 el('listActions').innerHTML=actions||'';
 closePanelsSilent();el('listOverlay').classList.add('open');if(anchor)restoreItemAnchor(anchor);else resetPanelScroll('listOverlay');syncPaused();sfx('click');
}

/* منزل العائلة: كل الشخصيات بأسمائها الفعلية وصورها، والضغط على الصورة
   يفتح كارت الشخصية بصفاتها وزر منح مكافأة فعّال. */
var FAMILY=[
 {id:'don',name:'الزعيم دون أدريان',prestige:3,face:[1,0],faceImg:'/img/hero-don-v342.webp?v=342'},
 {id:'roco',name:'روكو',prestige:2,face:[1,2],faceImg:'/img/hero-roco-v342.webp?v=342'},
 {id:'victor',name:'فيكتور الذئب',prestige:3,face:[1,3],faceImg:'/img/hero-victor-v342.webp?v=342'},
 {id:'sofia',name:'الدكتورة صوفيا',prestige:2,face:[1,4],faceImg:'/img/hero-sofia-v342.webp?v=342'},
 {id:'cairo',name:'كايرو',prestige:1,face:[2,0],faceImg:'/img/hero-cairo-v342.webp?v=342'},
 {id:'anastasia',name:'أناستازيا',prestige:2,face:[2,1],faceImg:'/img/hero-anastasia-v342.webp?v=342'},
 {id:'zero',name:'زيرو',prestige:3,face:[2,2],faceImg:'/img/hero-zero-v342.webp?v=342'},
 {id:'valeria',name:'فاليريا',prestige:2,face:[2,3],faceImg:'/img/hero-valeria-v342.webp?v=342'},
 {id:'marco',name:'ماركو',prestige:2,face:[2,4],faceImg:'/img/hero-marco-v342.webp?v=342'},
 {id:'vivian',name:'فيفيان كروس',prestige:2,face:[2,3],faceImg:'/img/hero-vivian-v342.webp?v=342'},
 {id:'clara',name:'كلارا مينديز',prestige:1,face:[1,4],faceImg:'/img/hero-clara-v342.webp?v=342'},
 {id:'fini',name:'فيني',prestige:1,face:[1,0],faceImg:'/img/hero-fini-v342.webp?v=342'},
 {id:'bruno',name:'برونو كوستا',prestige:1,face:[1,3],faceImg:'/img/hero-bruno-v342.webp?v=342'},
 {id:'chef',name:'الشيف',prestige:1,face:[2,0],faceImg:'/img/hero-chef-v342.webp?v=342'},
 {id:'diego',name:'الضابط دييجو',prestige:2,face:[2,2],faceImg:'/img/hero-diego-v342.webp?v=342'},
 {id:'volkov',name:'القاضي فولكوف',prestige:3,face:[2,2],faceImg:'/img/hero-volkov-v342.webp?v=342'},
 {id:'lawyer',name:'المحامي أليخاندرو',prestige:3,face:[2,4],faceImg:'/img/hero-lawyer-v342.webp?v=342'},
 {id:'giuseppe',name:'جوزيبي صاحب المحل',prestige:2,face:[1,0],faceImg:'/img/hero-giuseppe-v342.webp?v=342'},
 {id:'silvano',name:'دون سيلفانو',prestige:3,face:[1,3],faceImg:'/img/hero-silvano-v342.webp?v=342'},
 {id:'renata',name:'المدام ريناتا',prestige:3,face:[2,3],faceImg:'/img/hero-renata-v342.webp?v=342'},
 {id:'wise',name:'الحكيم',prestige:3,face:[1,3],faceImg:'/img/hero-wise-v342.webp?v=342'},
 {id:'gabriel',name:'جابرييل',prestige:3,face:[1,0],faceImg:'/img/hero-gabriel-v342.webp?v=342'},
 {id:'armsdealer',name:'تاجر السلاح',prestige:3,face:[1,3],faceImg:'/img/hero-armsdealer-v342.webp?v=342'}
];
/* شخصيات كل مبنى الخاصة به، ومنزل العائلة يجمع الكل */
var BUILDING_CHARS={
 palace:['don','vivian','wise','silvano','gabriel'],training:null,bikers:['roco'],mercenaries:['victor','armsdealer'],
 hospital:['sofia','clara'],garage:['cairo'],range:['anastasia'],tower:['zero'],
 casino:['valeria','chef','renata'],bank:['marco','giuseppe'],port:['fini','bruno'],police:['diego'],court:['volkov','lawyer']
};
function charFaceStyle(c){return c.faceImg?('background-image:url('+c.faceImg+');background-size:contain;background-repeat:no-repeat;background-position:center;background-color:#05051f'):faceStyle(c.face)}
function renderFamilyChars(buildingId){
 var building=buildingById(buildingId);if(!building||!building.open){el('bChars').innerHTML='';return}
 var ids=BUILDING_CHARS[buildingId];
 var list=ids?FAMILY.filter(function(c){return ids.indexOf(c.id)>=0}):(buildingId==='training'?FAMILY:[]);
 el('bChars').innerHTML='<div class="chars-grid">'+list.map(function(c){
   var n=(player.rewards&&player.rewards[c.id])||0;
   var sk=(player.char_skills&&player.char_skills[c.id])||{};
   return '<button type="button" class="char-card" onclick="openCharCard(\\''+c.id+'\\')" aria-label="'+esc(c.name)+'">'
    +'<div class="cf" style="'+charFaceStyle(c)+'"></div><span>'+esc(c.name)+(n?' 🎁×'+n:'')+(sk.rank?' 🌳'+sk.rank:'')+'</span></button>';
  }).join('')+'</div>';
}
function openCharCard(id){
 if(el('buildingOverlay')&&el('buildingOverlay').classList.contains('open')&&currentBuilding)charCardReturn={type:'building',id:currentBuilding};
 else if(el('listOverlay')&&el('listOverlay').classList.contains('open')&&(el('listTitle').textContent||'').indexOf('العصابة')>=0)charCardReturn={type:'map'};
 lastCharCard=id;
 var c=null;FAMILY.forEach(function(x){if(x.id===id)c=x});if(!c)return;
 var n=(player.rewards&&player.rewards[c.id])||0;
 var lvl=(player.char_levels&&player.char_levels[c.id])||1;
 var body='<div class="char-row approved-char-row"><div class="char-face approved-char-face" role="img" aria-label="'+esc(c.name)+'" style="'+charFaceStyle(c)+'"></div>'
  +'<div class="char-say"><div class="char-name">'+esc(c.name)+' <small>مستوى '+ratio(lvl,10)+'</small></div>'
  +(c.id==='don'
    ? '<div class="info-line">دخل الزعيم بيزيد تلقائيًا في عداد الدخل فوق الشاشة الرئيسية</div>'
    : '<div class="info-line">مكافآت سابقة: <b>'+n+'</b></div>')
  +'<div class="info-line">👑 هيبة <b>'+ratio(player.prestige,100)+'</b> • مساهمة <b>+'+((player.char_prestige&&player.char_prestige[c.id])||0)+'</b></div>'
  +'</div></div>'+skillTreeHtml(c);
 openList('👑 كارت '+c.name,body,
  (c.id==='don'?'':'<button class="decision-btn" type="button" onclick="grantReward(\\''+c.id+'\\')">🎁 منح مكافأة بـ 500 💵</button>')
  +'<button class="decision-btn" type="button" onclick="promoteChar(\\''+c.id+'\\')">⬆️ ترقية بـ '+(1000*lvl).toLocaleString('en-US')+' 💵</button>'
  +'<button class="decision-btn" type="button" onclick="charMission(\\''+c.id+'\\')">🎯 مهمة خاصة</button>'
  +'<button class="decision-btn" type="button" onclick="charDialogue(\\''+c.id+'\\')">💬 حوار</button>');
}

function skillTreeHtml(c){
 var sk=(player.char_skills&&player.char_skills[c.id])||null;
 if(!sk||!sk.options)return '';
 var pips='';for(var i=1;i<=5;i++)pips+=(i<=sk.rank?'★':'☆');
 var head='<div class="skill-tree"><h4>🌳 شجرة مهارات '+esc(c.name)+' <span class="skill-pips">'+pips+'</span></h4>'
  +'<div class="info-line">اختار مهارة واحدة. مفتوحة لحد رتبة '+ratio(sk.max_rank_by_building,5)+' مع تطوير المبنى.</div>'
  +'<div class="skill-options">';
 var opts=sk.options.map(function(o){
  var selected=sk.branch===o.branch;
  var otherLocked=sk.branch!==null&&!selected;
  var maxed=sk.rank>=5;
  var btn;
  if(otherLocked)btn='<button class="ghost-btn" type="button" disabled>🔒 الأسلوب التاني اتثبت</button>';
  else if(maxed)btn='<button class="ghost-btn" type="button" disabled>👑 أعلى رتبة مهارة</button>';
  else if(!sk.unlocked)btn='<button class="ghost-btn" type="button" disabled>🔒 تتفتح عند مستوى مبنى '+sk.required_building_level+'</button>';
  else btn='<button class="gold-btn" type="button" onclick="upgradeSkill(\\''+c.id+'\\','+o.branch+')">'
    +(selected?'⬆️ طوّر لرتبة '+sk.next_rank:'✅ اختار وطوّر لرتبة '+sk.next_rank)
    +' بـ '+sk.next_cost.toLocaleString('en-US')+' 💵</button>'
    +'<button class="ghost-btn" type="button" onclick="upgradeSkillGems(\\''+c.id+'\\','+o.branch+')">💎 أو بـ '+(sk.next_rank*5)+' جوهرة</button>';
  return '<div class="skill-option'+(selected?' selected':'')+(otherLocked?' locked':'')+'"><b>'+esc(o.name)
   +(selected?' — أسلوبك الحالي رتبة '+sk.rank:'')+'</b><small>'+esc(o.desc)+'</small>'+btn+'</div>';
 }).join('');
 return head+opts+'</div></div>';
}
async function upgradeSkillGems(id,branch){
 var sk=(player.char_skills&&player.char_skills[id])||{};
 var cost=(sk.next_rank||1)*5;
 if((player.gems||0)<cost){showMoneyPopup(0,'الجواهر مش كفاية للمهارة — محتاج '+cost+' 💎 ومعاك '+(player.gems||0));return}
 var j=await act('/api/upgrade-skill',{character:id,branch:branch,pay:'gems'},'upgrade');
 if(j)openCharCard(id);
}
async function upgradeSkill(id,branch){
 var sk=(player.char_skills&&player.char_skills[id])||{};
 if(sk.next_cost&&!moneyCheck(sk.next_cost,'تطوير المهارة'))return;
 var j=await act('/api/upgrade-skill',{character:id,branch:branch},'upgrade');
 if(j)openCharCard(id);
}
async function promoteChar(id){
 var lvl=(player.char_levels&&player.char_levels[id])||1;
 if(!moneyCheck(1000*lvl,'ترقية الشخصية'))return;
 var j=await act('/api/promote',{character:id},'upgrade');
 if(j)openCharCard(id);
}
async function charMission(id){
 var j=await act('/api/char-mission',{character:id},'collect');
 if(j)openCharCard(id);
}
var CHOICE_ICONS=['🤝','👁️','🪶'];
var CHOICE_TAGS=['هيبة وولاء','حكمة وسرية','دبلوماسية ومخاطر'];

function openLevelDialogue(){
 var d=player.level_dialogue;if(!d||d.completed)return;
 pendingResult=null;resetDialogueChoice();dialogueReturn=captureDialogueReturn({type:'events'});
 var c=null;FAMILY.forEach(function(x){if(x.id===d.character)c=x});if(!c)c={id:d.character,name:d.from,face:[1,0]};
 openList('⭐ '+esc(d.title)+' — '+esc(d.from),dialogueScreen(c,d),
  d.choices.map(function(t,i){
   return '<button class="decision-btn wide-choice" style="animation-delay:'+(i*0.13)+'s" type="button" onclick="levelDialogueChoice('+i+')"><span class="ic">'+CHOICE_ICONS[i%3]+'</span><span>'+esc(t)+'<small>'+CHOICE_TAGS[i%3]+'</small></span><span class="arr">‹</span></button>';
  }).join(''),d.scene||sceneForChar(c.id));
 typeInto('dlgText',d.text);
}
async function levelDialogueChoice(choice){
 if(dialogueBusy||pendingResult||dialogueChosen)return;
 var d=player.level_dialogue;if(!d)return;
 var text=(d.choices&&d.choices[choice])||'';
 if(!lockDialogueChoices('listActions'))return;dialogueBusy=true;hideMsg();
 var bossMsg=await typeSend('charLog',text);
 var j=await act('/api/level-dialogue',{level:d.level,id:d.id,choice:choice},'scenario');
 if(j){
  var dlg=j.dialogue||{};
  if(dlg.boss&&dlg.boss!==text)await retypeSend(bossMsg,dlg.boss);
  dialogueBusy=false;queueResult('charLog','listActions',dlg.from||d.from,dlg.reply||j.message,dlg.effects,j.message);
 }else{
  dialogueBusy=false;appendDialogueError('charLog');
 }
}
function dialogueScreen(c,d){
 var pct=Math.max(0,Math.min(100,player.prestige));
 var heroStyle=charFaceStyle(c);
 return '<div class="info-line">فيرونا نوار • مستوى '+player.level+' • حوار '+(d.step||1)+' من '+(d.total||6)+'</div>'
  +'<div class="dlg-prestige"><span class="crown">👑</span><div class="dlg-bar" dir="ltr" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><i style="width:'+pct+'%"></i></div><b>'+ratio(player.prestige,100)+'</b></div>'
  +'<div class="cine-stage approved-dialogue-stage"><div class="dlg-hero cine-char approved-dialogue-hero" role="img" aria-label="'+esc(d.from||c.name)+'" style="'+heroStyle+'"></div>'
  +'<div class="dlg-scene-emoji">'+(SCENE_EMOJI[d.scene||sceneForChar(c.id)]||'')+'</div>'
  +'<div class="cine-bar"><div class="cine-name">'+esc(d.from||c.name)+'</div>'
  +'<div class="cine-text"><span id="dlgText"></span></div>'
  +'<div class="typing-dots" id="dlgTyping">يكتب الآن <i></i><i></i><i></i></div></div></div>'
  +'<div class="chat-log" id="charLog"></div>'
  +'<div class="dlg-choose">اختر ردّك</div>';
}
function typeInto(id,text,done){
 var elx=el(id);if(!elx){done&&done();return}
 var i=0;var timer=setInterval(function(){i++;elx.textContent=text.slice(0,i);
  if(i>=text.length){clearInterval(timer);var t=el('dlgTyping');if(t)t.style.display='none';done&&done()}},18);
}
function charDialogue(id){
 pendingResult=null;resetDialogueChoice();dialogueReturn=charCardReturn||{type:'map'};
 var c=null;FAMILY.forEach(function(x){if(x.id===id)c=x});if(!c)return;
 var d=(player.dialogues&&player.dialogues[id])||{title:'حوار',from:c.name,text:'يا زعيم، الأجواء بتتغير في المدينة.. تأمرني بإيه النهاردة؟',choices:['خليك حاسم وجاهز','دلني على مكسب سريع','هدّي الأجواء حوالينا'],step:1,total:6};
 openList('💬 '+esc(d.title||'حوار')+' — '+esc(c.name),dialogueScreen(c,d),
  d.choices.map(function(t,i){
   return '<button class="decision-btn wide-choice" style="animation-delay:'+(i*0.13)+'s" type="button" onclick="charDialogueChoice(\\''+c.id+'\\','+i+')"><span class="ic">'+CHOICE_ICONS[i%3]+'</span><span>'+esc(t)+'<small>'+CHOICE_TAGS[i%3]+'</small></span><span class="arr">‹</span></button>';
  }).join(''),d.scene||sceneForChar(c.id));
 typeInto('dlgText',d.text);
}
async function charDialogueChoice(id,choice){
 if(dialogueBusy||pendingResult||dialogueChosen)return;
 var c=null;FAMILY.forEach(function(x){if(x.id===id)c=x});if(!c)return;
 var d=(player.dialogues&&player.dialogues[id])||{choices:[]};
 var text=(d.choices&&d.choices[choice])||'';
 if(!lockDialogueChoices('listActions'))return;dialogueBusy=true;hideMsg();
 var bossMsg=await typeSend('charLog',text);
 var j=await act('/api/char-dialogue',{character:id,choice:choice,dialogue_id:d.id},'scenario');
 if(j){
  var dlg=j.dialogue||{};
  if(dlg.boss&&dlg.boss!==text)await retypeSend(bossMsg,dlg.boss);
  dialogueBusy=false;queueResult('charLog','listActions',dlg.from||c.name,dlg.reply||j.message,dlg.effects,j.message);
 }else{
  dialogueBusy=false;appendDialogueError('charLog');
 }
}
async function grantReward(id){
 if(!moneyCheck(500,'منح المكافأة'))return;
 var j=await act('/api/reward',{character:id},'collect');
 if(j)openCharCard(id);
}
var gangPage=0;
function gangMembers(){
 if(player.gang_members&&player.gang_members.length)return player.gang_members;
 return FAMILY.map(function(c){return {id:c.id,name:c.name,type:'character',level:(player.char_levels&&player.char_levels[c.id])||1,skill_rank:0,prestige_contribution:(player.char_prestige&&player.char_prestige[c.id])||0}});
}
function gangMemberFace(m){
 var c=null;FAMILY.forEach(function(x){if(x.id===m.id)c=x});
 if(c)return charFaceStyle(c);
 if(m.face)return faceStyle(m.face);
 return faceStyle([1,0]);
}
function openFamily(page){
 if(!player)return;
 var members=gangMembers();
 var perPage=6,pages=Math.max(1,Math.ceil(members.length/perPage));
 gangPage=Math.max(0,Math.min(pages-1,page||0));
 var slice=members.slice(gangPage*perPage,gangPage*perPage+perPage);
 var body='<div class="gang-head"><h4>👥 أفراد العصابة</h4><div class="gang-sub">كل الأعضاء '+members.length+' — العضو الجديد ينضم هنا تلقائيًا</div></div>'
  +'<div class="gang-stats"><div class="gang-stat">💪 '+ratio(player.power==null?10:player.power,100)+'<small>قوة الزعيم</small></div>'
  +'<div class="gang-stat">👑 '+ratio(player.prestige,100)+'<small>هيبة الزعيم</small></div>'
  +'<div class="gang-stat">❤️ '+player.loyalty+'<small>ولاء العيلة</small></div></div>'
  +'<div class="gang-grid">'+slice.map(function(m){
    var click=m.type==='character'?'openCharCard(\\''+m.id+'\\')':'openGangMember(\\''+m.id+'\\')';
    return '<button type="button" class="gang-member" onclick="'+click+'" aria-label="'+esc(m.name)+'">'
     +'<div class="gang-portrait" style="'+gangMemberFace(m)+'"></div><b>'+esc(m.name)+'</b>'
     +'<small>'+(m.role?esc(m.role)+' • ':'')+'مستوى '+(m.level||1)+(m.count?' • العدد '+m.count:'')+'</small>'
     +'<small>'+(m.skill_name?'🌳 '+esc(m.skill_name)+' رتبة '+m.skill_rank:(m.building_name?esc(m.building_name):'عضو في العصابة'))+'</small>'
     +'<div class="gang-pwr">👑 مساهمة الهيبة +'+(m.prestige_contribution||0)+'</div></button>';
  }).join('')+'</div>'
  +'<div class="gang-pager"><button class="gang-arrow" type="button" aria-label="الصفحة اللي قبلها" onclick="openFamily('+(gangPage-1)+')" '+(gangPage===0?'disabled':'')+'>‹</button>'
  +Array.from({length:pages},function(_,i){return '<button class="gang-page-num'+(i===gangPage?' on':'')+'" type="button" onclick="openFamily('+i+')">'+(i+1)+'</button>'}).join('')
  +'<button class="gang-arrow" type="button" aria-label="الصفحة اللي بعدها" onclick="openFamily('+(gangPage+1)+')" '+(gangPage>=pages-1?'disabled':'')+'>›</button></div>'
  +'<div class="gang-page-label">صفحة '+(gangPage+1)+' من '+pages+'</div>';
 var pending=(player.applicants||[]).filter(function(a){return a.pending});
 if(pending.length){
  body+='<div class="info-line" style="margin-top:10px"><b>📝 طلبات توظيف مستنية قرارك:</b> '
   +pending.map(function(a){return esc(a.pending.name)+' ('+esc(a.title)+')'}).join(' • ')
   +' — اقبل من مبناه وهينضم هنا تلقائيًا.</div>';
 }
 body+='<div class="list-row"><div class="rank">🤝</div><div><b>التحالفات</b><small>'+(player.alliances_unlocked?'مفتوحة، كوّن تحالفك':'مقفولة لحد مستوى 35 — إنت مستوى '+player.level)+'</small></div><b>'+(player.alliances_unlocked?'✅':'🔒')+'</b></div>';
 openList('👥 العصابة',body,'<button class="gold-btn wide" type="button" onclick="closePanels()">🗺️ ارجع للخريطة</button>');
 setListBg(18.7,40.2);
 document.querySelector('#listOverlay .panel').style.width='min(560px,94vw)';
}
function openGangMember(id){
 var m=null;gangMembers().forEach(function(x){if(x.id===id)m=x});if(!m)return;
 var body='<div class="gang-head"><div class="gang-portrait" style="'+gangMemberFace(m)+'"></div><h4>'+esc(m.name)+'</h4>'
  +'<div class="gang-sub">'+esc(m.role||'عضو عصابة')+(m.nationality?' • '+esc(m.nationality):'')+'</div></div>'
  +'<div class="info-line">مستوى '+(m.level||1)+(m.skill?' • مهارة '+m.skill:'')+(m.loyalty?' • ولاء '+m.loyalty:'')
  +(m.count?' • العدد '+m.count:'')+'<br>انضم لقائمة العصابة تلقائيًا بعد قبوله.</div>';
 openList('👥 '+esc(m.name),body,'<button class="gold-btn wide" type="button" onclick="openFamily(gangPage)">👥 ارجع لأفراد العصابة</button>');
}
function openEvents(){
 if(!player)return;
 var sc=player.scenario;
 var body='<div class="list-row"><div class="rank">📜</div><div><b>'+esc(sc.title||'مهمة جديدة')+'</b><small>رسالة من '+esc(sc.from)+' مستنية قرارك</small></div><b>جديد</b></div>'
  +(player.challenge&&player.challenge.available?'<div class="list-row"><div class="rank">⚔️</div><div><b>تحدي: '+esc(player.challenge.title)+'</b><small>'+esc(player.challenge.from)+' مستني قرارك — هيبتك '+ratio(player.prestige,100)+'</small></div><b>جديد</b></div>':'')
  +(player.level_dialogue&&!player.level_dialogue.completed?'<div class="list-row"><div class="rank">⭐</div><div><b>'+esc(player.level_dialogue.title)+'</b><small>'+esc(player.level_dialogue.from)+' مستني قرارك — حوار واحد لكل مستوى</small></div><b>جديد</b></div>':'')
  +'<div class="list-row"><div class="rank">🔥</div><div><b>حرارة الشرطة</b><small>'+(player.heat>=60?'الشرطة مركزة معاك، هدّي اللعب كام يوم':player.heat>=30?'الشرطة بدأت تلاحظك':'الوضع هادي والشرطة مش واخدة بالها')+'</small></div><b>'+player.heat+'</b></div>'
  +'<div class="list-row"><div class="rank">🤝</div><div><b>التحالفات</b><small>'+(player.alliances_unlocked?'مفتوحة، كوّن تحالفك':'تتفتح عند مستوى 35')+'</small></div><b>'+player.level+'/35</b></div>'
  +((player.applicants||[]).filter(function(a){return a.pending}).map(function(a){
     return '<div class="list-row"><div class="rank">📝</div><div><b>طلب توظيف: '+esc(a.pending.name)+'</b><small>مقدم على وظيفة '+esc(a.title)+' — افتح مبناه واقبل أو ارفض</small></div><b>جديد</b></div>';
    }).join(''));
 openList('🎯 الأحداث',body,(player.level_dialogue&&!player.level_dialogue.completed?'<button class="decision-btn wide" type="button" onclick="openLevelDialogue()">⭐ افتح حوار المستوى '+player.level_dialogue.level+'</button>':'')+'<button class="gold-btn wide" type="button" onclick="openScenario()">📜 افتح المهمة الحالية</button>');
 setListBg(80.3,87.9);
}
function openShop(keepScroll){
 if(!player)return;
 var cm=currentMission();
 var body=(cm&&missionDest(cm)==='shop'&&!cm.done?'<div class="mission-banner">🎯 <b>مهمتك هنا:</b> '+esc(cm.title)+' ('+ratio(cm.progress,cm.target)+')<br>اشتري مقتنى من اللي تحت وتخلص المهمة.</div>':'')
  +'<div class="list-row"><div class="rank">📝</div><div><b>توظيف الحراس والقوات</b><small>الحراس والقناصة وحراس الميناء ومشغلو الاتصالات والهاكر بيقدموا على وظيفة في مبانيهم، والدراجون والمرتزقة بيتجندوا بأعداد</small></div><b>قبول/رفض</b></div>';
 var actions='<button class="ghost-btn wide" type="button" onclick="closePanels()">🗺️ ارجع للخريطة</button>';
 body+='<div class="info-line" style="margin-top:10px"><b>💎 رصيد جواهرك: '+(player.gems||0)+' جوهرة نادرة</b> — شراء الجواهر للهليكوبتر واليخت والطيارة بس، وكل تطوير المقتنيات بالفلوس بس</div>'
  +'<div class="info-line"><b>مقتنيات الزعيم للشراء</b> — هيبة المقتنيات عندك +'+(player.item_prestige_total||0)+' من حد +'+(player.item_prestige_cap||24)+' مدى الحياة</div>'
  +'<div class="items-grid">'+player.items.map(function(it){
   var locked=!it.owned&&!it.unlocked;
   return '<div class="item-card" data-item-id="'+it.id+'"><img loading="lazy" src="'+it.image+'" alt="'+esc(it.name)+'">'
    +'<div class="it-body"><b>'+esc(it.name)+'</b>'
    +'<small>المستوى '+(it.display_level||((it.level||0)+'/'+it.max_level))+'</small><small>هيبة +'+it.prestige+'</small>'
    +(it.owned
      ? '<button class="ghost-btn" type="button" onclick="openPossessions()">👑 في مقتنياتك مستوى '+it.display_level+(it.legacy?' إرثي':'')+'</button>'
      : locked
        ? '<button class="ghost-btn" type="button" disabled>🔒 يتفتح عند مستوى لاعب '+it.unlock_level+'</button>'
        : '<button class="gold-btn" type="button" onclick="buyItem(\\''+it.id+'\\')">اشتري بـ '+it.price.toLocaleString('en-US')+' 💵</button>'
          +(it.gem_price?'<button class="ghost-btn" type="button" onclick="buyItemGems(\\''+it.id+'\\')">💎 اشتري بـ '+it.gem_price+' جوهرة</button>':''))
    +'</div></div>';
  }).join('')+'</div>';
 openList('🛒 المتجر — فلوسك '+player.money.toLocaleString('en-US')+' • جواهرك 💎 '+(player.gems||0),body,actions,null,keepScroll);
 setListBg(18.7,27.6);
 document.querySelector('#listOverlay .panel').style.width='min(620px,94vw)';
}
async function openBoard(){
 try{
  var rows=await api('/api/leaderboard');
  var body=rows.length?rows.map(function(r,i){
    return '<div class="list-row"><div class="rank">'+(i+1)+'</div><div><b>'+esc(r.name)+'</b><small>'+esc(r.city)+' • مستوى '+r.level+'</small></div><b>👑 '+r.prestige+'</b></div>';
   }).join(''):'<p class="info-line">لسه مفيش زعماء على اللوحة.</p>';
  openList('🏆 لوحة الصدارة',body,'<button class="ghost-btn wide" type="button" onclick="openBoard()">🔄 حدّث اللوحة</button>');
 setListBg(80.3,27.6);
 }catch(e){sfx('error');setMsg(e.error||'لوحة الصدارة مش متاحة',true)}
}
function openChat(){
 if(!player)return;
 var msgs=[
  ['فيني','البوابة آمنة يا زعيم، والسور تحت عينينا.'],
  ['فيفيان كروس','اجتماعات الليلة جاهزة، وملفات الصفقات على مكتبك.'],
  ['الدكتورة صوفيا','المستشفى جاهزة لأي طارئ، ما تقلقش على رجالتك.'],
  ['روكو','الدراجين جاهزين وبيستنوا إشارتك يا زعيم.']
 ];
 var body=msgs.map(function(m){
  return '<div class="list-row"><div class="rank">💬</div><div><b>'+esc(m[0])+'</b><small>'+esc(m[1])+'</small></div><b></b></div>';
 }).join('');
 openList('💬 دردشة العيلة',body,'<button class="gold-btn wide" type="button" onclick="openScenario()">✉️ افتح رسالة المهمة</button>');
 setListBg(80.3,62.7);
}
function openPossessions(keepScroll){
 if(!player)return;
 var owned=player.items.filter(function(it){return it.owned});
 var body;
 if(!owned.length){
  body='<p class="info-line" style="text-align:center;padding:18px 6px">💎 مقتنياتك فاضية لسه يا زعيم.<br>اشتري أول مقتنى من المتجر، وهينزل هنا مستوى 1 وتطوّره بالفلوس بس لحد حده.</p>';
 }else{
  body='<div class="info-line"><b>هيبة المقتنيات +'+(player.item_prestige_total||0)+' / +'+(player.item_prestige_cap||24)+'</b> — الهيبة في الشراء والمراحل الكبرى بس، وبعد الحد شارة و5 💎 بدل الهيبة</div>'
   +'<div class="items-grid">'+owned.map(function(it){
   return '<div class="item-card" data-item-id="'+it.id+'"><img loading="lazy" src="'+it.image+'" alt="'+esc(it.name)+'">'
    +'<div class="it-body"><b>'+esc(it.name)+'</b>'
    +'<small>المستوى '+it.display_level+'</small><small>هيبة +'+(it.upgrade_prestige||0)+'</small>'
    +(it.upgrade_cost
      ? '<button class="gold-btn" type="button" onclick="upgradeItem(\\''+it.id+'\\')">⬆️ طوّر بـ '+it.upgrade_cost.toLocaleString('en-US')+' 💵</button>'
      : '<button class="ghost-btn" type="button" disabled>'+(it.legacy?'👑 مستوى إرثي محفوظ كامل':'👑 أعلى مستوى '+it.max_level)+'</button>')
    +'</div></div>';
  }).join('')+'</div>';
 }
 openList('💎 مقتنيات الزعيم — فلوسك '+player.money.toLocaleString('en-US')+' • جواهرك '+(player.gems||0),body,
  '<button class="gold-btn wide" type="button" onclick="openShop()">🛒 اشتري من المتجر</button>',null,keepScroll);
 setListBg(18.7,27.6);
 document.querySelector('#listOverlay .panel').style.width='min(620px,94vw)';
}
async function upgradeItem(id){
 var it=null;player.items.forEach(function(x){if(x.id===id)it=x});
 if(it&&it.upgrade_cost&&!moneyCheck(it.upgrade_cost,'تطوير '+it.name))return;
 var anchor=captureItemAnchor(id);keepListScroll=true;var j=await act('/api/upgrade-item',{item:id},'upgrade');keepListScroll=false;
 if(j)openPossessions(anchor);
}
async function buyItemGems(id){
 var it=null;player.items.forEach(function(x){if(x.id===id)it=x});
 if(it&&it.gem_price&&(player.gems||0)<it.gem_price){showMoneyPopup(0,'الجواهر مش كفاية لـ'+it.name+' — محتاج '+it.gem_price+' 💎 ومعاك '+(player.gems||0));return}
 var anchor=captureItemAnchor(id);keepListScroll=true;var j=await act('/api/buy-item',{item:id,pay:'gems'},'collect');keepListScroll=false;
 if(j)openShop(anchor);
}
async function buyItem(id){
 var it=null;player.items.forEach(function(x){if(x.id===id)it=x});
 if(it&&!it.unlocked){showMoneyPopup(0,it.name+' مقفولة — تتفتح عند مستوى لاعب '+it.unlock_level);return}
 if(it&&!moneyCheck(it.price,'شراء '+it.name))return;
 var anchor=captureItemAnchor(id);keepListScroll=true;var j=await act('/api/buy-item',{item:id},'collect');keepListScroll=false;
 if(j)openShop(anchor);
}

/* v3.23 فصل المقدمة والمهام + حوار سينمائي + كاميرا تطير */
function currentMission(){
 if(!player||!player.chapter||!player.chapter.missions)return null;
 var m=player.chapter.missions.find(function(x){return x.id===player.chapter.current})||null;
 if(m&&!m.done&&!m.pending_reward&&!missionBuildingReady(m))return null;
 return m;
}
function missionBuildingReady(m){
 if(!m||m.pending_reward)return false;
 var d=m.dest||(m.type==='items'?'shop':m.type==='dialogues'?'training':m.building);
 if(d==='shop')return true;
 var b=buildingById(d);
 return !!(b&&b.mission_ready);
}
function missionDest(m){
 if(!m||!missionBuildingReady(m))return null;
 if(m.dest)return m.dest;
 if(m.type==='items')return 'shop';
 if(m.type==='dialogues')return 'training';
 return m.building;
}
function missionGoLabel(m){
 var d=missionDest(m);
 if(d==='shop')return '🛒 روح للمتجر';
 if(d==='training')return '🏠 افتح منزل العائلة';
 return 'اذهب للمبنى ‹';
}
function goMissionDest(m){
 if(!m)return;
 var d=missionDest(m);
 if(!d)return;
 if(d==='shop'){openShop();return}
 closePanelsSilent();flyToBuilding(d,2.25);sfx('click');
 setTimeout(function(){openBuilding(d)},950);
}
function renderMissionBar(){
 var bar=el('missionBar');if(!bar)return;
 var m=currentMission();
 if(!m||(!m.done&&!missionBuildingReady(m))){bar.classList.add('hidden');return}
 bar.classList.remove('hidden');
 el('missionBarText').innerHTML='<small>📜 '+esc(m.chapter_title||player.chapter.title)+' — مرحلة '+m.stage+' • '+esc(m.char||'')+'</small>'
  +esc(m.title)+' ('+ratio(m.progress,m.target)+')'+(m.done&&!m.claimed?' — خلصت! 🎁':'');
 var btn=el('missionBarBtn');
 if(btn){
  if(m.done&&!m.claimed){btn.textContent='🎁 استلم المكافأة';btn.onclick=function(){claimMission(m.id,true)}}
  else{btn.textContent=missionGoLabel(m);btn.onclick=function(){goCurrentMission()}}
 }
}
function flyToBuilding(id,scale){
 var s=SPOTS[id];if(!s)return;
 var r=mapRect(),target=Math.min(4.5,Math.max(mapMinScale,scale||2.2));
 var cx=(CITY_X+s.lx/100*CITY_W)*mapWorldW,cy=(CITY_Y+(s.y+s.h/2)/100*CITY_H)*mapWorldH;
 var start={scale:mapScale,tx:mapTX,ty:mapTY},t0=performance.now();
 function frame(t){
  var k=Math.min(1,(t-t0)/900),e=1-Math.pow(1-k,3);
  mapScale=start.scale+(target-start.scale)*e;
  mapTX=start.tx+((r.width/2-cx*target)-start.tx)*e;
  mapTY=start.ty+((r.height/2-cy*target)-start.ty)*e;
  clampMap();applyMap();
  if(k<1)requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
}
function goCurrentMission(){
 var m=currentMission();if(!m)return;
 if(m.done&&!m.claimed){claimMission(m.id,true);return}
 goMissionDest(m);
}
function openChapter(){
 if(!player||!player.chapter)return;
 var ch=player.chapter;
 var lastChapter=0;
 var body=ch.missions.map(function(m){
   var head='';
   if(m.chapter!==lastChapter){lastChapter=m.chapter;
    head='<div class="info-line"><b>📜 '+esc(m.chapter_title)+'</b><br>🎯 '+esc(m.chapter_goal)+'</div>';}
   var isCurrent=ch.current===m.id;
   var btn=m.claimed?'<b>✅ اتاخدت</b>'
    :m.locked?'<b>🔒 بعد اللي قبلها</b>'
    :m.done?'<button class="gold-btn" type="button" onclick="claimMission(\\''+m.id+'\\')">🎁 استلم المكافأة</button>'
    :!missionBuildingReady(m)?'<b>🔒 بعد فتح المبنى</b>'
    :'<button class="gold-btn" type="button" onclick="goMissionById(\\''+m.id+'\\')">'+missionGoLabel(m)+'</button>';
   return head+'<div class="mission-row"><div class="rank">'+(m.main?'👑':m.claimed?'✅':'📜')+'</div><div><b>'+esc(m.title)+'</b>'
    +'<small>'+esc(m.desc||'')+'</small>'
    +'<small>مرحلة '+m.stage+' — '+esc(m.difficulty)+' • '+esc(m.char||'')+' • التقدم '+ratio(m.progress,m.target)+' • المكافأة '+m.reward.money.toLocaleString('en-US')+' 💵 + '+m.reward.gems+' 💎 + هيبة '+m.reward.prestige+' 👑</small></div>'+btn+'</div>';
  }).join('')
  +((ch.upcoming_buildings&&ch.upcoming_buildings.length)?'<div class="info-line"><b>🔁 ترتيب المباني الجاي — أضعف مبنى مؤهل + تناوب محفوظ</b><br>المبنى يدخل الدورة بس بعد بلوغ مستوى فتحه وتنفيذ وظيفته وتفعيل تطويره وفتحه فعليًا.</div>'
    +ch.upcoming_buildings.map(function(x,i){return '<div class="mission-row"><div class="rank">'+(i+1)+'</div><div><b>'+esc(x.name)+' — مستوى '+x.target+'</b><small>أهمية '+x.importance+' • تأثير قرار '+x.ranking.decision_impact+' • أضعف مبنى '+x.ranking.weakest+' • تناوب '+x.ranking.rotation+' • مجموع '+x.ranking.total+'</small></div><b>جاي</b></div>'}).join(''):'')
  +'<div class="list-row"><div class="rank">📩</div><div><b>'+esc(player.scenario.title||'رسالة مهمة')+'</b><small>رسالة من '+esc(player.scenario.from)+' مستنية قرارك</small></div><b>جديد</b></div>';
 openList('📜 مهام الفصول',body,
  '<button class="decision-btn wide" type="button" onclick="openScenario()">📩 افتح رسالة المهمة</button>'
  +'<button class="gold-btn wide" type="button" onclick="closePanels()">🗺️ ارجع للخريطة</button>');
 setListBg(49.5,27.6);
}
function goMission(buildingId){
 var b=buildingById(buildingId);if(!b||!b.mission_ready)return;
 closePanelsSilent();flyToBuilding(buildingId,2.25);sfx('click');
 setTimeout(function(){openBuilding(buildingId)},950);
}
function goMissionById(id){
 var m=player&&player.chapter?player.chapter.missions.find(function(x){return x.id===id}):null;
 if(m)goMissionDest(m);
}
var claimingMission=false;
async function claimMission(id,fromBar){
 if(claimingMission)return;claimingMission=true;
 var btn=el('missionBarBtn');if(btn)btn.disabled=true;
 var j=await act('/api/chapter-mission',{id:id,action:'claim'},'collect');
 claimingMission=false;if(btn)btn.disabled=false;
 if(j&&!fromBar)openChapter();
 if(j&&fromBar){closePanelsSilent();renderMissionBar()}
}
var cineSteps=[],cineIdx=0,cineDone=null,cineTyping=null;
function cineChar(id){
 var c=null;FAMILY.forEach(function(x){if(x.id===id)c=x});
 return c||{id:id,name:id,face:[1,0]};
}
function playCinematic(title,steps,done){
 cineSteps=steps;cineIdx=0;cineDone=done||null;
 el('cineTitle').textContent=title;el('cineLog').innerHTML='';
 closePanelsSilent();el('cineOverlay').classList.add('open');syncPaused();sfx('scenario');
 renderCineStep();
}
function closeCine(){
 if(cineTyping){clearInterval(cineTyping);cineTyping=null}
 el('cineOverlay').classList.remove('open');syncPaused();sfx('click');
}
function renderCineStep(){
 var step=cineSteps[cineIdx];var stage=el('cineStage');
 if(!step){closeCine();if(cineDone)cineDone();return}
 if(step.narration){
  stage.innerHTML='<div class="cine-figure"><div class="cine-paper">'+esc(step.narration)+'</div></div>'
   +'<div class="cine-bar"><div class="cine-name">المدينة</div><div class="cine-text">'+esc(step.narration)+'</div>'
   +'<button class="ok-gold-btn" type="button" onclick="nextCine()">موافق</button></div>';
  return;
 }
 var isBoss=step.who==='boss';
 var c=cineChar(isBoss?'don':step.who);
 var style=charFaceStyle(c);
 stage.innerHTML='<div class="cine-figure"><div class="cine-char'+(isBoss?' boss-side':'')+'" style="'+style+'"></div>'
  +(step.choices?'<div class="cine-choices">'+step.choices.map(function(t,i){
     return '<button class="decision-btn wide-choice" type="button" onclick="chooseCine('+i+')"><span class="ic">'+CHOICE_ICONS[i%3]+'</span><span>'+esc(t)+'</span><span class="arr">‹</span></button>';
    }).join('')+'</div>':'')+'</div>'
  +'<div class="cine-bar"><div class="cine-name">'+esc(isBoss?'أنا':c.name)+'</div>'
  +'<div class="cine-text"><span id="cineText"></span></div>'
  +(step.choices?'':'<button class="ok-gold-btn" type="button" onclick="nextCine()">موافق</button>')+'</div>';
 var target=el('cineText'),text=step.text||'',i=0;
 if(cineTyping)clearInterval(cineTyping);
 cineTyping=setInterval(function(){i++;if(target)target.textContent=text.slice(0,i);
  if(i>=text.length){clearInterval(cineTyping);cineTyping=null}},20);
}
function nextCine(){cineIdx++;renderCineStep()}
function chooseCine(i){
 var step=cineSteps[cineIdx];
 /* اختيار واحد بس: كل الاختيارات تختفي فورًا ويبقى اختيار الزعيم */
 var box=document.querySelector('.cine-choices');if(box)box.innerHTML='';
 if(step&&step.onChoice)step.onChoice(i);
}
function startTakeover(){
 if(!player||player.chapter.takeover_done){setMsg('مجمع الدراجين بقى بتاعك خلاص يا زعيم');return}
 flyToBuilding('bikers',2.4);
 playCinematic('⚔️ الاستيلاء على مجمع الدراجين',[
  {who:'vivian',text:'يا زعيم، مجمع الدراجين هو مفتاح الشوارع. لو بقى تحت إيدك، المدينة كلها هتعرف إن الزعيم الجديد وصل.'},
  {who:'boss',text:'جهزي الرجالة يا فيفيان.. أنا رايح لروكو بنفسي.'},
  {narration:'تتحرك سيارة الزعيم نحو مجمع الدراجين، والمحركات تسكت واحدًا بعد الآخر عند وصوله.'},
  {who:'roco',text:'المدينة بتتكلم عنك يا زعيم.. جاي تزورنا ولا جاي تاخد المجمع؟'},
  {who:'boss',text:'أنا جاي آخد مكاني الطبيعي.. وانت تختار تكون معايا ولا ضدي.',
   choices:['نتفاوض: المجمع تحت حمايتي','أهدد: المجمع بتاعي من النهاردة','أشتري المجمع بسعر يرضيكم'],
   onChoice:function(i){finishTakeover(i)}}
 ],null);
}
async function finishTakeover(i){
 var j=await act('/api/chapter-mission',{action:'takeover',choice:i},'scenario');
 if(j){
  var d=j.dialogue||{};
  cineSteps=[{who:'boss',text:d.boss||''},{who:'roco',text:d.reply||j.message}];
  cineIdx=0;cineDone=function(){showResultScreen(d.from||'روكو',d.reply||j.message,d.effects,j.message,{type:'chapter'})};
  renderCineStep();
 }else{
  cineSteps=[{narration:lastActError||'القرار ما اتنفذش، جرّب تاني يا زعيم'}];
  cineIdx=0;cineDone=function(){openChapter()};renderCineStep();
 }
}
/* v3.26 مهام قرار سينمائية: مجلس العائلة وصفقة الميناء */
var DECISION_CINE={
 council1:{title:'👑 مجلس العائلة الأول',building:'palace',steps:[
  {who:'wise',text:'جمعت كبار العائلة يا ابني.. المدينة بقت تحت إيدك، والقرار الليلة هيحدد شكل حكمك.'},
  {who:'vivian',text:'الأحياء مستنية تعرف: هتحكم بالعدل، ولا بالقبضة، ولا بالكرم؟'},
  {narration:'تسكت القاعة كلها وكل العيون على الزعيم.'},
  {who:'boss',text:'اسمعوني كويس.. قراري الليلة قانون المدينة من بكرة.',
   choices:['حكم عادل بين الأحياء','قبضة حديد وإتاوة أعلى','مكافآت للرجالة الأول']} ]},
 port_deal:{title:'⚓ صفقة الميناء الكبرى',building:'port',steps:[
  {who:'fini',text:'الشحنة وصلت يا زعيم، وأصحابها مستنيين كلمتك على الرصيف.'},
  {who:'bruno',text:'البوابة مقفولة والحراسة جاهزة.. القرار قرارك يا زعيم.'},
  {narration:'تقف الشاحنات في صمت تحت أضواء الميناء.'},
  {who:'boss',text:'الميناء ده بتاعي.. والشحنة دي هتمشي بشروطي أنا.',
   choices:['شراكة بالنص مع أصحابها','سيطرة كاملة على الشحنة','تمرير هادي بلا أثر']} ]}
};
function startDecisionMission(id){
 var cine=DECISION_CINE[id];if(!cine||!player)return;
 var m=player.chapter.missions.find(function(x){return x.id===id});
 if(m&&m.done){setMsg('المهمة خلصت يا زعيم، استلم مكافأتها من الشريط تحت 🎁');return}
 flyToBuilding(cine.building,2.4);
 var steps=cine.steps.map(function(st){
  if(st.choices)return {who:st.who,text:st.text,choices:st.choices,
   onChoice:function(i){finishDecisionMission(id,i)}};
  return st;});
 playCinematic(cine.title,steps,null);
}
async function finishDecisionMission(id,i){
 var j=await act('/api/chapter-mission',{id:id,action:'decision',choice:i},'scenario');
 if(j){
  var d=j.dialogue||{};
  var fromId=id==='council1'?'wise':'fini';
  cineSteps=[{who:'boss',text:d.boss||''},{who:fromId,text:d.reply||j.message}];
  cineIdx=0;cineDone=function(){renderMissionBar();showResultScreen(d.from||(fromId==='wise'?'الحكيم':'فيني'),d.reply||j.message,d.effects,j.message,{type:'chapter'})};
  renderCineStep();
 }else{
  cineSteps=[{narration:lastActError||'القرار ما اتنفذش، جرّب تاني يا زعيم'}];
  cineIdx=0;cineDone=function(){openChapter()};renderCineStep();
 }
}
async function googleLogin(){
 try{var j=await api('/api/auth/google/login-start','POST',{});location.href=j.url}
 catch(e){alert(e.error||'ربط Google لسه محتاج إعداد من محمد')}
}
async function googleLink(){
 if(player&&player.google_linked){
  if(!confirm('إلغاء ربط حساب Google؟ تقدمك يفضل محفوظ.'))return;
  try{await api('/api/auth/google/unlink','POST',{});player.google_linked=false;player.google_email=null;show(player);setMsg('اتلغى ربط Google يا زعيم')}catch(e){alert(e.error||'حصلت مشكلة')}
  return;
 }
 try{var j=await api('/api/auth/google/link-start','POST',{});location.href=j.url}
 catch(e){alert(e.error||'ربط Google لسه محتاج إعداد من محمد')}
}
async function logout(){
 if(player&&!player.google_linked&&!confirm('حسابك مش مربوط بـGoogle، وتسجيل الخروج هيقفل الدخول للحساب ده. متأكد؟'))return;
 try{await api('/api/auth/logout','POST',{})}catch(e){}
 localStorage.removeItem('dondaro_token');tok=null;player=null;
 closePanelsSilent();el('loginOverlay').classList.add('open');syncPaused();sfx('click');
}
/* v3.25 أشخاص 3D حقيقيون بـThree.js: نموذج GLB واحد (رجل بدلة من
   Quaternius، ترخيص CC0) بحركتي Walk/Idle، يُستنسخ 7 مرات بألوان
   مختلفة ويمشون في مسارات شوارع محددة بين المباني والبوابة والميناء
   والسوق، ذهابًا وعودة، ويلتقون فتظهر فقاعة كلام ويقفون لحظة.
   الكانفس فوق الخريطة ومواضعهم تُحسب من نفس تحويل الزوم والسحب،
   فحجمهم وموضعهم مربوطان بالخريطة دائمًا. بلا دوائر وبلا قفز. */
/* HUMAN-SCALE: مولّد من src/human-scale.js بواسطة tools/sync-ui.py — لا تعدّله هنا مباشرة */
// مقياس بشري موحد لخريطة DONDARO.
// المرجع: عرض خريطة 1152px -> شخص 9x18px ثابت.
// كل أبعاد الأشخاص على الخريطة تمر من هنا، ولا مقياس منفصل في أي نظام رسم.
const HUMAN_SCALE = Object.freeze({
  referenceMapWidth: 1152,
  referenceHeight: 18,
  referenceWidth: 9,
  heightRatio: 18 / 1152,
  widthRatio: 9 / 1152
});

// أسماء توافقية للكود والاختبارات السابقة، مشتقة من الثابت الموحد فقط.
const HUMAN_REFERENCE_MAP_WIDTH = HUMAN_SCALE.referenceMapWidth;
const HUMAN_HEIGHT_RATIO = HUMAN_SCALE.heightRatio;
const HUMAN_WIDTH_RATIO = HUMAN_SCALE.widthRatio;
const HUMAN_MIN_VARIANT = 1;
const HUMAN_MAX_VARIANT = 1;

const humanDimensionsCache = new Map();

function clampHumanVariant(variant) {
  const v = Number.isFinite(variant) ? variant : 1;
  if (v < HUMAN_MIN_VARIANT) return HUMAN_MIN_VARIANT;
  if (v > HUMAN_MAX_VARIANT) return HUMAN_MAX_VARIANT;
  return v;
}

// displayedMapWidth هو عرض الخريطة المعروض فعليًا بالبكسل
// (mapWorldW * mapScale). لا حد أعلى أو أدنى بالبكسل على الحجم:
// الشخص يكبر ويصغر بنفس نسبة الزوم تمامًا كالمباني والمركبات.
// الحجم ثابت 9x18 لكل الأشخاص؛ variant توافقية فقط وتُثبّت عند 1.
function getHumanDimensions(displayedMapWidth, variant) {
  const mapWidth = Number.isFinite(displayedMapWidth) && displayedMapWidth > 0
    ? displayedMapWidth : 0;
  const scale = clampHumanVariant(variant === undefined ? 1 : variant);
  const key = mapWidth + "|" + scale;
  let dims = humanDimensionsCache.get(key);
  if (!dims) {
    dims = Object.freeze({
      width: mapWidth * HUMAN_SCALE.widthRatio * scale,
      height: mapWidth * HUMAN_SCALE.heightRatio * scale,
      variant: scale,
      mapWidth: mapWidth,
    });
    // كاش محدود: عرض الخريطة يتغير مع الزوم باستمرار، فلا نمو بلا حد.
    if (humanDimensionsCache.size > 64) humanDimensionsCache.clear();
    humanDimensionsCache.set(key, dims);
  }
  return dims;
}

// أبعاد الشخص على الشاشة من تحويل الكاميرا الحالي نفسه:
// worldWidth هو عرض عالم الخريطة قبل الزوم، وzoom هو mapScale الحالي.
function getHumanScreenDimensions(worldWidth, zoom, variant) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return getHumanDimensions(worldWidth * z, variant);
}

// تحويل نقطة عالم (نسب مئوية من الخريطة) إلى شاشة بنفس معادلة الخريطة:
// screenX = tx + (x/100 * worldW) * zoom. السحب يزيح الموضع فقط ولا
// يغير الأبعاد، والزوم يغير الموضع والأبعاد بنفس النسبة.
function humanWorldToScreen(point, view) {
  return [
    view.tx + (point[0] / 100) * view.worldW * view.zoom,
    view.ty + (point[1] / 100) * view.worldH * view.zoom,
  ];
}
/* /HUMAN-SCALE */
/* أصول بشرية واقعية مطلوبة: الأساسي رجل مافيا ببدلة وقبعة سوداء
   وقميص أبيض وربطة حمراء وحذاء أسود ووقفة واثقة وإضاءة دافئة،
   والبديلان حارس بمعطف فحمي طويل وقفازات، ورجل ببدلة كحلية وربطة
   ذهبية. التحميل مستقل لكل نموذج، ولو ملف GLB الواقعي غير متوفر
   يرجع بأمان إلى citizen-male.glb الحالي من غير ادعاء أن تلوين
   الخامة جعله واقعيًا. */
var HUMAN_MODEL_ASSETS={
 mafia:{path:'/models/mafia-boss.glb?v=1',label:'رجل مافيا: بدلة وقبعة سوداء وقميص أبيض وربطة حمراء وحذاء أسود'},
 guard:{path:'/models/guard-overcoat.glb?v=1',label:'حارس: معطف فحمي طويل وقفازات'},
 navy:{path:'/models/navy-suit.glb?v=1',label:'رجل ببدلة كحلية وربطة ذهبية'},
 fallback:{path:'/models/citizen-male.glb?v=1',label:'النموذج الحالي الاحتياطي'}
};
var PEOPLE=[
 {name:'فيني',model:'mafia',tint:0x2a3a5f,category:'family',startGate:'family_home',speed:30,heightVariant:1},
 {name:'برونو كوستا',model:'guard',tint:0x1a1a22,category:'mercenaries',startGate:'mercenaries',speed:28,heightVariant:1},
 {name:'كلارا مينديز',model:'navy',tint:0xe8ecf2,category:'civilian',startGate:'hospital',speed:27,heightVariant:1},
 {name:'فيكتور الذئب',model:'guard',tint:0x3a4030,category:'mercenaries',startGate:'range',speed:29,heightVariant:1},
 {name:'روكو',model:'mafia',tint:0x4a1414,category:'bikers',startGate:'bikers',speed:31,heightVariant:1},
 {name:'فيفيان كروس',model:'navy',tint:0x6b1220,category:'family',startGate:'palace',speed:27,heightVariant:1},
 {name:'الشيف',model:'fallback',tint:0xf2ead8,category:'civilian',startGate:'bank',speed:26,heightVariant:1}
];
var peopleGateSim=null;
function peopleGateOpts(){
 var locked=new Set();
 if(player&&player.buildings)player.buildings.forEach(function(b){if(b.locked)locked.add(b.id)});
 return {level:(player&&player.level)||1,lockedBuildingIds:locked};
}
var peopleState={ready:false,error:null,walkers:[]};
window.__people3d=peopleState;
function buildActors(){
 el('actors').innerHTML='';
 el('envoyLayer').innerHTML='<button type="button" class="bubble" id="gateBubble" '
  +'style="left:31.8%;top:24.8%" onclick="openScenario()"></button>'
  +'<button type="button" class="bubble" id="challengeBubble" '
  +'style="left:66.8%;top:24.8%" onclick="openChallenge()"></button>';
 updateBubble();updateChallengeBubble();
 if(window.requestIdleCallback)requestIdleCallback(function(){initPeople3D()},{timeout:900});
 else setTimeout(initPeople3D,250);
}
/* [main + character-manager] تحميل النموذج واستنساخ الشخصيات */
async function initPeople3D(){
 if(peopleState.started)return;peopleState.started=true;
 try{
  var THREE=await import('three');
  var gltfMod=await import('three/addons/loaders/GLTFLoader.js');
  var skelMod=await import('three/addons/utils/SkeletonUtils.js');
  var canvas=el('people3d');
  var renderer=new THREE.WebGLRenderer({canvas:canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  var scene=new THREE.Scene();
  var camera=new THREE.OrthographicCamera(0,1,0,-1,-100,100);
  camera.position.z=50;
  scene.add(new THREE.HemisphereLight(0xfff2d8,0x2a1a12,1.9));
  var sun=new THREE.DirectionalLight(0xffd9a0,2.4);sun.position.set(30,60,80);scene.add(sun);
  var loader=new gltfMod.GLTFLoader();
  try{var meshopt=await import('three/addons/libs/meshopt_decoder.module.js');
   loader.setMeshoptDecoder(meshopt.MeshoptDecoder);}catch(e){}
  function prepareHumanAsset(gltf,requestedKey,loadedKey){
   gltf.scene.updateMatrixWorld(true);
   /* Bounding Box حقيقي من النموذج المحمل: الحجم والمركز وأسفل
      القدمين، وبه يتحدد الارتكاز Bottom Center بلا طفو أو غوص. */
   var box=new THREE.Box3().setFromObject(gltf.scene);
   var size=new THREE.Vector3(),center=new THREE.Vector3();
   box.getSize(size);box.getCenter(center);
   if(!(size.y>0))throw new Error('human model has empty bounding box');
   var walkClip=gltf.animations.find(function(a){return /walk/i.test(a.name)})||gltf.animations[0];
   var idleClip=gltf.animations.find(function(a){return /idle/i.test(a.name)})||walkClip;
   return {gltf:gltf,requestedKey:requestedKey,loadedKey:loadedKey,
    realistic:loadedKey!=='fallback',box:box,size:size,center:center,
    modelH:size.y,walkClip:walkClip,idleClip:idleClip};
  }
  var fallbackGltf=await loader.loadAsync(HUMAN_MODEL_ASSETS.fallback.path);
  var fallbackAsset=prepareHumanAsset(fallbackGltf,'fallback','fallback');
  var humanAssets={fallback:fallbackAsset};
  var humanModelStatus={};
  for(var modelKey of ['mafia','guard','navy']){
   try{
    var modelGltf=await loader.loadAsync(HUMAN_MODEL_ASSETS[modelKey].path);
    humanAssets[modelKey]=prepareHumanAsset(modelGltf,modelKey,modelKey);
    humanModelStatus[modelKey]={loaded:true,realistic:true,path:HUMAN_MODEL_ASSETS[modelKey].path};
   }catch(modelError){
    humanAssets[modelKey]=fallbackAsset;
    humanModelStatus[modelKey]={loaded:false,realistic:false,fallback:'citizen-male.glb',
     path:HUMAN_MODEL_ASSETS[modelKey].path,error:String(modelError&&modelError.message||modelError)};
   }
  }
  peopleState.humanModelStatus=humanModelStatus;
  peopleState.realisticHumanAssetsReady=['mafia','guard','navy'].every(function(k){return humanModelStatus[k].loaded});
  var modelH=fallbackAsset.modelH;
  var box=fallbackAsset.box;
  var shadowGeo=new THREE.CircleGeometry(1,20);
  var shadowMat=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.35,depthWrite:false});
  var namesEl=el('peopleNames');
  namesEl.innerHTML=PEOPLE.map(function(p){return '<div class="pname">'+esc(p.name)+'</div>'}).join('')
   +'<div class="meet3d" id="meetBubble" style="display:none">💬</div>';
  var nameEls=namesEl.querySelectorAll('.pname');
  var meetEl=el('meetBubble');
  peopleGateSim=new PeopleGateSim(roadNet,PEOPLE.map(function(d,i){return {id:'person_'+i,category:d.category,startGate:d.startGate,speed:d.speed,scheduleIndex:i}}),peopleGateOpts());
  peopleState.collisionValidator=new PeopleCollisionValidator(roadNet,{
   schedule:function(callback){
    if(window.requestIdleCallback)requestIdleCallback(callback,{timeout:500});
    else setTimeout(callback,0);
   },
   onUpdate:function(validator){
    peopleState.gatesValid=validator.gatesValid;
    peopleState.routesValid=validator.routesValid;
    peopleState.collisionOk=validator.collisionOk;
    peopleState.collisionValidation=validator.status;
    peopleState.collisionValidationVersion=validator.version;
    peopleState.collisionValidationError=validator.error;
   }
  });
  peopleState.collisionValidator.start(roadNet);
  var walkers=PEOPLE.map(function(p,i){
   var asset=humanAssets[p.model]||fallbackAsset;
   var obj=skelMod.clone(asset.gltf.scene);
   /* ارتكاز أسفل منتصف القدمين: مركز النموذج أفقيًا عند نقطة
      الشخصية، وأسفل Bounding Box عند إحداثياتها بالضبط. */
   obj.position.set(-asset.center.x,-asset.box.min.y,-asset.center.z);
   obj.traverse(function(n){
    if(n.isMesh){n.frustumCulled=false;
     if(!asset.realistic&&n.material&&n.material.color){n.material=n.material.clone();
      /* تلوين خفيف للنموذج الاحتياطي فقط؛ لا يحوّله إلى واقعي */
      n.material.color.lerp(new THREE.Color(p.tint),0.32);if(n.material.emissive)n.material.emissive=new THREE.Color(0x1a1208);}}
   });
   var shadow=new THREE.Mesh(shadowGeo,shadowMat);
   shadow.scale.set(asset.size.x*0.42,asset.size.x*0.15,1);shadow.position.z=-0.01;
   var pivot=new THREE.Group();pivot.add(obj);
   var group=new THREE.Group();group.add(shadow);group.add(pivot);scene.add(group);
   /* [character-animation] Walk/Idle بـAnimationMixer وdelta */
   var mixer=new THREE.AnimationMixer(obj);
   var walk=mixer.clipAction(asset.walkClip);walk.play();
   var idle=mixer.clipAction(asset.idleClip);idle.enabled=true;idle.setEffectiveWeight(0);idle.play();
   var agent=peopleGateSim.agents[i];
   return {def:p,agent:agent,obj:obj,pivot:pivot,group:group,asset:asset,modelH:asset.modelH,mixer:mixer,walk:walk,idle:idle,
    x:agent.pos[0],y:agent.pos[1],nameEl:nameEls[i]};
  });
  peopleState.walkers=walkers;peopleState.ready=true;peopleState.modelH=modelH;peopleState.getHumanDimensions=getHumanDimensions;peopleState.humanDimensions=function(variant){return getHumanDimensions(mapWorldW*mapScale,variant)};peopleState.box={min:box.min.toArray(),max:box.max.toArray()};
  peopleState.positions=function(){return walkers.map(function(w){return {name:w.def.name,x:+w.x.toFixed(2),y:+w.y.toFixed(2),state:w.agent.state,active:w.agent.active,currentGate:w.agent.currentGate,targetGate:w.agent.targetGate,category:w.agent.category,adult:w.agent.adult,weaponVisible:w.agent.weaponVisible}})};
  peopleState.minCenterGapPx=function(){return peopleGateSim.currentMinCenterGapPx};
  peopleState.currentMinCenterGapPx=peopleState.minCenterGapPx;
  peopleState.minCenterGapEverPx=function(){return peopleGateSim.minCenterGapEverPx};
  peopleState.activePeopleCount=function(){return peopleGateSim.activeCount()};
  var clock=new THREE.Clock();
  var meetCooldown=0,meetUntil=0;
  function vehicleNearPerson(w){
   var vehicles=(typeof patrolVehicles!=='undefined'?patrolVehicles:[])
    .concat(typeof missionVehicles!=='undefined'?missionVehicles:[]);
   for(var vi=0;vi<vehicles.length;vi++){
    var v=vehicles[vi];
    if(!v||!v.sim||!v.sim.pos||v.sim.delay>0)continue;
    var vdx=(v.sim.pos[0]-w.x)/100*mapWorldW;
    var vdy=(v.sim.pos[1]-w.y)/100*mapWorldH;
    var clear=(v.cfg&&v.cfg.length?v.cfg.length/100*mapWorldW:28)/2
      +getHumanDimensions(mapWorldW,w.def.heightVariant).width;
    if(vdx*vdx+vdy*vdy<clear*clear)return true;
   }
   return false;
  }
  function frame(){
   requestAnimationFrame(frame);
   var dt=Math.min(0.05,clock.getDelta());
   if(document.hidden)return;
   var r=mapRect();
   if(canvas.width!==Math.round(r.width*renderer.getPixelRatio())||canvas.height!==Math.round(r.height*renderer.getPixelRatio())){
    renderer.setSize(r.width,r.height,false);
    camera.left=0;camera.right=r.width;camera.top=0;camera.bottom=-r.height;camera.updateProjectionMatrix();
   }
   var paused=document.hidden||!!document.querySelector('.overlay.open');
   /* مقياس بشري موحد من src/human-scale.js: ارتفاع الشخص 18/1152 من
      عرض الخريطة المعروض (18px على مرجع 1152px) وعرضه نصفه، بلا سقف
      بكسل ثابت، فيكبر ويصغر بنفس نسبة الزوم تمامًا كالمباني والمركبات.
      CITY_W=1 حاليًا، وضربها يحفظ الصيغة لو تغيرت منطقة المدينة. */
   var displayedMapWidth=mapWorldW*mapScale;
   var humanDimensions=getHumanDimensions(displayedMapWidth);
   var personH=humanDimensions.height;
   /* [crowd-ai + dialogue-system] لقاءات: اتنين قريبين يقفوا لحظة وفقاعة كلام فوقهم */
   meetCooldown-=dt;
   var meeting=null;
   if(!paused&&meetCooldown<=0){
    for(var i=0;i<walkers.length&&!meeting;i++)for(var j=i+1;j<walkers.length;j++){
     var a=walkers[i],b=walkers[j];
     if(!a.agent.active||!b.agent.active)continue;
     var dx=(a.x-b.x)/100*mapWorldW,dy=(a.y-b.y)/100*mapWorldH;
     if(dx*dx+dy*dy<38*38){meeting=[a,b];break}
    }
    if(meeting&&peopleGateSim.startMeeting(meeting[0].agent.id,meeting[1].agent.id,2.4)){meetCooldown=9;meetUntil=performance.now()+2400;meetEl.textContent='💬 '+meeting[0].def.name+' و'+meeting[1].def.name;
     meetEl.dataset.x=(meeting[0].x+meeting[1].x)/2;meetEl.dataset.y=Math.min(meeting[0].y,meeting[1].y);
     meetEl.style.display='';}
   }
   if(meetEl.style.display!=='none'&&performance.now()>meetUntil)meetEl.style.display='none';
   if(!paused){
    peopleGateSim.setOpts(peopleGateOpts());
    peopleGateSim.externalWaitIds=new Set(walkers.filter(function(w){return w.agent.active&&vehicleNearPerson(w)}).map(function(w){return w.agent.id}));
    peopleGateSim.step(dt);
   }
   walkers.forEach(function(w){
    w.x=w.agent.pos[0];w.y=w.agent.pos[1];
    w.moving=!paused&&!!w.agent.moving;
    w.vehiclePause=peopleGateSim.externalWaitIds.has(w.agent.id);
    var dirX=Math.cos(w.agent.heading),dirY=Math.sin(w.agent.heading);
    w.dirX=dirX;w.dirY=dirY;
    w.pivot.rotation.y=Math.atan2(dirX,-dirY);
    if(w.moving){
     w.walk.setEffectiveWeight(1);w.idle.setEffectiveWeight(0);
     var stridePx=Math.max(1,getHumanDimensions(mapWorldW,w.def.heightVariant).height*2.4);
     w.walk.timeScale=w.def.speed/stridePx;
    }else{
     w.walk.setEffectiveWeight(0);w.idle.setEffectiveWeight(1);
    }
    w.mixerDt=paused?0:dt;
    /* [map-camera] نفس تحويل الخريطة بالضبط: لا زوم مستقل للكانفس.
       إحداثيات عالم لا شاشة، وارتكاز Bottom Center عند القدمين:
       أصل النموذج عند الأرض والجسم يمتد لأعلى، والظل عند نقطة التلامس. */
    var dims=getHumanDimensions(displayedMapWidth,w.def.heightVariant);
    var sx=mapTX+(w.x/100)*mapWorldW*mapScale;
    var sy=mapTY+(w.y/100)*mapWorldH*mapScale;
    /* الحارة اليمنية ومسافة الأمان محسوبة داخل PeopleGateSim */
    /* Depth Sorting: الأقرب لأسفل الشاشة أمام الأبعد، داخل طبقة
       الأشخاص فقط؛ أزرار الواجهة والتسميات في طبقات أعلى دائمًا */
    /* Depth Sorting بين الشخصيات فقط: الأقرب لأسفل الخريطة أمام الأبعد.
       لا ادعاء إخفاء خلف مباني صورة الخريطة بلا نظام حجب بصري حقيقي. */
    w.group.position.set(sx,-sy,(w.y/100)*40-20);
    /* تكبير موحد على المحاور الثلاثة من ارتفاع Bounding Box الحقيقي */
    w.group.scale.setScalar(dims.height/w.modelH);
    w.group.visible=!!w.agent.active&&sx>-60&&sx<r.width+60&&sy>-80&&sy<r.height+60;
    /* تقليل التحديث خارج الشاشة: لا AnimationMixer لشخص غير ظاهر */
    if(w.group.visible&&w.mixerDt){w.mixer.update(w.mixerDt);}
    w.mixerDt=0;
    if(w.nameEl){w.nameEl.style.left=Math.max(26,Math.min(r.width-26,sx))+'px';w.nameEl.style.top=Math.max(46,sy-dims.height-2)+'px';
     w.nameEl.style.display=(w.group.visible&&sy-dims.height>40)?'':'none';}
   });
   if(meetEl.style.display!=='none'){
    meetEl.style.left=(mapTX+((+meetEl.dataset.x)/100)*mapWorldW*mapScale)+'px';
    meetEl.style.top=(mapTY+((+meetEl.dataset.y)/100)*mapWorldH*mapScale-personH-22)+'px';
   }
   renderer.render(scene,camera);
  }
  frame();
 }catch(e){
  peopleState.error=String(e&&e.message||e);
  /* بديل هادي: الخريطة تشتغل من غير أشخاص لو WebGL أو التحميل فشل */
 }
}

function updateChallengeBubble(){
 var b=el('challengeBubble');if(!b)return;
 if(!player||!player.challenge||!player.challenge.available||bubbleTurn%2===0){b.style.display='none';return}
 b.style.display='';
 var ch=player.challenge;
 b.textContent='⚔️ '+ch.from+': '+ch.title+'.. دوس هنا';
}

function sceneForChallenge(ch){
 if(/شرطة|دييجو/.test(ch.from+ch.title))return 'police';
 if(/محكمة|قاضي|محامي/.test(ch.from+ch.title))return 'court';
 if(/سوق|محل|إتاوة|جوزيبي/.test(ch.from+ch.title+ch.text))return 'market';
 return 'office';
}
var SCENE_OF={wise:'office',vivian:'office',roco:'bikers',victor:'mercenary',sofia:'hospital',clara:'hospital',cairo:'garage',anastasia:'range',zero:'screens',valeria:'casino',chef:'kitchen',marco:'bank',fini:'port',bruno:'port',diego:'police',volkov:'court',lawyer:'court',giuseppe:'market',silvano:'rival',renata:'casino',don:'office',gabriel:'office',armsdealer:'mercenary'};
var SCENE_EMOJI={office:'🪟',bikers:'🏍️',mercenary:'🪖',hospital:'🛏️',garage:'🚗',range:'🎯',screens:'💻',casino:'🎰',kitchen:'🍳',bank:'🏦',port:'⚓',police:'🚓',court:'⚖️',market:'🏪',rival:'♟️'};
function sceneForChar(id){return SCENE_OF[id]||'office'}
function typeSend(logId,text){
 return new Promise(function(resolve){
  var log=el(logId);if(!log){resolve(null);return}
  var msg=document.createElement('div');msg.className='chat-msg out';
  msg.style.minHeight='0';
  msg.innerHTML='<b>أنا:</b> <span class="typing"></span>';
  log.appendChild(msg);scrollLogInside(log);
  var span=msg.querySelector('.typing');var i=0;
  var timer=setInterval(function(){
   i++;span.textContent=text.slice(0,i);
   if(i>=text.length){clearInterval(timer);span.classList.remove('typing');scrollLogInside(log);resolve(msg)}
  },28);
 });
}
/* رسالة الزعيم مرة واحدة: النص الكامل يحل محل نص الزر القصير في نفس الفقاعة، لا فقاعة تانية */
function retypeSend(msg,text){
 return new Promise(function(resolve){
  if(!msg){resolve();return}
  msg.style.minHeight='0';
  var span=msg.querySelector('span');if(!span){resolve();return}
  span.className='typing';span.textContent='';var i=0;
  var timer=setInterval(function(){
   i++;span.textContent=text.slice(0,i);
   if(i>=text.length){clearInterval(timer);span.classList.remove('typing');scrollLogInside(msg.closest('.chat-log'));resolve()}
  },28);
 });
}
function appendReply(logId,from,text){
 var log=el(logId);if(!log)return;
 var msg=document.createElement('div');msg.className='chat-msg in';
 msg.innerHTML='<b>'+esc(from)+':</b> '+esc(text);
 log.appendChild(msg);scrollLogInside(log);
}
function openChallenge(){
 if(!player||!player.challenge)return;
 pendingResult=null;resetDialogueChoice();dialogueReturn=captureDialogueReturn({type:'map'});
 var ch=player.challenge;
 if(!ch.available){setMsg('التحدي الجاي بعد '+Math.ceil(ch.next_in_seconds/60)+' دقيقة يا زعيم');return}
 var body='<div class="info-line">👑 هيبة الزعيم: <b>'+ratio(player.prestige,100)+'</b> (الحد الأدنى 10) — القرار الصح يرفعها والخطأ ينزلها بنسب صغيرة</div>'
  +'<div class="chat-log" id="challengeLog"><div class="chat-msg in"><b>'+esc(ch.from)+':</b> '+esc(ch.text)+'</div></div>';
 openList('⚔️ تحدي: '+ch.title,body,
  ch.choices.map(function(c,i){
   return '<button class="decision-btn'+(ch.choices.length%2&&i===ch.choices.length-1?' wide':'')+'" type="button" onclick="chooseChallenge('+i+')">'+esc(c)+'</button>';
  }).join(''),sceneForChallenge(ch));
}
async function chooseChallenge(i){
 if(dialogueBusy||pendingResult||dialogueChosen)return;
 var ch=player.challenge;var text=ch.choices[i];if(!lockDialogueChoices('listActions'))return;dialogueBusy=true;hideMsg();
 var bossMsg=await typeSend('challengeLog',text);
 var j=await act('/api/challenge',{challenge_id:ch.id,choice:i},'scenario');
 if(j){
  var dlg=j.dialogue||{};
  if(dlg.boss&&dlg.boss!==text)await retypeSend(bossMsg,dlg.boss);
  dialogueBusy=false;queueResult('challengeLog','listActions',dlg.from||ch.from,dlg.reply||j.message,dlg.effects,j.message);updateChallengeBubble();
 }else{
  dialogueBusy=false;appendDialogueError('challengeLog');
 }
}
function updateBubble(){
 var b=el('gateBubble');if(!b)return;
 if(!player||(player.challenge&&player.challenge.available&&bubbleTurn%2===1)){b.style.display='none';return}
 b.style.display='';
 var sc=player.scenario;
 b.textContent=bubbleTurn%2===0
  ? '💬 فيني: رسالة من '+sc.from+'.. دوس هنا'
  : '💬 برونو كوستا: قرارك في «'+(sc.title||'المهمة')+'»';
}
setInterval(function(){
 if(document.hidden||document.querySelector('.overlay.open'))return;
 bubbleTurn++;updateBubble();updateChallengeBubble();
},6000);
document.addEventListener('visibilitychange',syncPaused);
/* موسيقى ومؤثرات WebAudio أصلية */
var audioCtx=null,masterGain=null,musicGain=null,musicOn=false,muted=false;
var bgMusic=null,musicWanted=true,musicArmed=false,musicStarting=false;
var STEP_SECONDS=0.42;
var CHORDS=[
 {bass:55.00,notes:[220.00,261.63,329.63,440.00]},
 {bass:43.65,notes:[174.61,220.00,261.63,349.23]},
 {bass:36.71,notes:[146.83,174.61,220.00,293.66]},
 {bass:41.20,notes:[164.81,207.65,246.94,329.63]}
];
var ARP=[0,1,2,3,2,1,2,3,0,1,2,3,2,3,2,1];
function ensureAudio(){
 if(audioCtx){if(audioCtx.state==='suspended')audioCtx.resume();return audioCtx}
 var AC=window.AudioContext||window.webkitAudioContext;
 if(!AC)return null;
 audioCtx=new AC();
 masterGain=audioCtx.createGain();masterGain.gain.value=0.55;masterGain.connect(audioCtx.destination);
 musicGain=audioCtx.createGain();musicGain.gain.value=0.16;musicGain.connect(masterGain);
 return audioCtx;
}
function tone(freq,start,dur,type,vol,dest,slideTo){
 if(!audioCtx)return;
 var o=audioCtx.createOscillator(),g=audioCtx.createGain();
 o.type=type||'sine';o.frequency.setValueAtTime(freq,start);
 if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,start+dur);
 g.gain.setValueAtTime(0.0001,start);
 g.gain.exponentialRampToValueAtTime(vol,start+0.015);
 g.gain.exponentialRampToValueAtTime(0.0001,start+dur);
 o.connect(g);g.connect(dest||masterGain);
 o.start(start);o.stop(start+dur+0.05);
}
function pad(freq,start,dur){
 if(!audioCtx)return;
 var o=audioCtx.createOscillator(),f=audioCtx.createBiquadFilter(),g=audioCtx.createGain();
 o.type='sawtooth';o.frequency.value=freq;
 f.type='lowpass';f.frequency.value=720;
 g.gain.setValueAtTime(0.0001,start);
 g.gain.linearRampToValueAtTime(0.045,start+dur*0.35);
 g.gain.linearRampToValueAtTime(0.0001,start+dur);
 o.connect(f);f.connect(g);g.connect(musicGain);
 o.start(start);o.stop(start+dur+0.05);
}
function noiseHit(start,dur,vol,highpass){
 if(!audioCtx)return;
 var len=Math.max(1,Math.floor(audioCtx.sampleRate*dur));
 var buf=audioCtx.createBuffer(1,len,audioCtx.sampleRate);
 var data=buf.getChannelData(0);
 for(var i=0;i<len;i++)data[i]=(Math.random()*2-1)*(1-i/len);
 var src=audioCtx.createBufferSource();src.buffer=buf;
 var f=audioCtx.createBiquadFilter();f.type=highpass?'highpass':'lowpass';f.frequency.value=highpass?6000:900;
 var g=audioCtx.createGain();g.gain.value=vol;
 src.connect(f);f.connect(g);g.connect(musicGain);
 src.start(start);
}
function ensureBgMusic(){
 if(!bgMusic){bgMusic=new Audio('/audio/silent-square.mp3?v=337');bgMusic.loop=true;bgMusic.volume=0.35;bgMusic.preload='auto'}
 return bgMusic;
}
function setMusicLabel(){
 var label=el('musicLbl');if(label)label.textContent=musicOn?'كتم':'الموسيقى';
}
function disarmMusicStart(){
 if(!musicArmed)return;
 musicArmed=false;
 document.removeEventListener('pointerdown',musicFirstInteraction,true);
 document.removeEventListener('touchstart',musicFirstInteraction,true);
 document.removeEventListener('keydown',musicFirstInteraction,true);
}
function musicFirstInteraction(event){
 var target=event&&event.target;
 if(target&&target.closest&&target.closest('#musicBtn,#settingsMusicBtn'))return;
 disarmMusicStart();
 startMusic(true);
}
function armMusicStart(){
 if(musicArmed||!musicWanted||musicOn)return;
 musicArmed=true;
 document.addEventListener('pointerdown',musicFirstInteraction,true);
 document.addEventListener('touchstart',musicFirstInteraction,true);
 document.addEventListener('keydown',musicFirstInteraction,true);
}
function startMusic(auto){
 if(!musicWanted)return;
 var music=ensureBgMusic();muted=false;
 if((musicOn&&!music.paused)||musicStarting){setMusicLabel();return}
 musicStarting=true;
 var pr;
 try{pr=music.play()}catch(e){pr=Promise.reject(e)}
 if(pr&&pr.then){
  pr.then(function(){musicStarting=false;if(!musicWanted){music.pause();musicOn=false;setMusicLabel();return}musicOn=true;disarmMusicStart();setMusicLabel()})
   .catch(function(){
    musicStarting=false;musicOn=false;setMusicLabel();if(!musicWanted)return;
    if(auto)armMusicStart();
    else setMsg('دوس تشغيل الموسيقى تاني يا زعيم',true);
   });
 }else{
  musicStarting=false;musicOn=true;disarmMusicStart();setMusicLabel();
 }
}
function toggleMusic(){
 var music=ensureBgMusic();
 if((musicOn&&!music.paused)||musicStarting){
  musicWanted=false;musicOn=false;muted=true;disarmMusicStart();music.pause();setMusicLabel();
 }else{
  musicWanted=true;muted=false;startMusic(false);
 }
}
function sfx(kind){
 if(muted||!ensureAudio())return;
 var t=audioCtx.currentTime+0.01;
 if(kind==='upgrade'){[392,523.25,659.25,783.99].forEach(function(f,i){tone(f,t+i*0.09,0.35,'triangle',0.22)})}
 else if(kind==='train'){for(var i=0;i<4;i++)tone(110,t+i*0.13,0.14,'sine',0.45,masterGain,45);tone(880,t+0.55,0.18,'square',0.06)}
 else if(kind==='scenario'){tone(220,t,0.7,'sawtooth',0.08,masterGain,207.65);tone(261.63,t+0.08,0.7,'triangle',0.18)}
 else if(kind==='collect'){[987.77,1318.51,1567.98].forEach(function(f,i){tone(f,t+i*0.07,0.25,'sine',0.18)})}
 else if(kind==='error'){tone(160,t,0.28,'square',0.1,masterGain,110)}
 else{tone(660,t,0.09,'triangle',0.14)}
}

/* زوم وسحب الخريطة: Pointer Events (توثيق MDN) — لمس بإصبع للسحب،
   إصبعين للقرص والتكبير، عجلة فأرة، أزرار +/−، ونقر مزدوج.
   كلها محلية بلا أي طلب سيرفر، وبحدود لا تخرج الخريطة عن الشاشة. */
var mapScale=1,mapTX=0,mapTY=0,mapWorldW=0,mapWorldH=0,mapMoved=0,mapDragEndAt=0,mapMinScale=0.78,mapMaxScale=4.5;
/* v3.28: الخريطة موسعة 1.5x حوالين المدينة (1728x3072) والمدينة المسورة في الثلثين الأوسطين،
   فالسحب في كل الاتجاهات يبين السور وما وراءه من محيط المدينة بلا فراغ. */
var CITY_X=0,CITY_Y=0,CITY_W=1,CITY_H=1;
function mapRect(){return el('mapWrap').getBoundingClientRect()}
function layoutMap(center){
 var r=mapRect();
 /* v3.12: الخريطة تغطي الشاشة كاملة (cover) بلا فراغ أسود، والسحب يوصل لحواف السور الأربعة */
 /* v3.22: الخريطة موسعة 1.12x وتغطي الشاشة كاملة، وامتداد محيطي من نفس الأجواء حوالين السور يملأ الأطراف عند السحب بلا فراغ بني */
 mapWorldW=Math.max(r.width,r.height*1152/2048);mapWorldH=mapWorldW*2048/1152;
 mapMinScale=(r.width/mapWorldW)*0.995; /* الخريطة الطولية كاملة العرض، وخلفية المدينة تملأ فوق وتحت بلا فراغ */
 var w=el('mapWorld');w.style.width=mapWorldW+'px';w.style.height=mapWorldH+'px';
 if(center){mapScale=mapMinScale;mapTX=r.width/2-0.50*mapWorldW*mapScale;mapTY=(r.height-mapWorldH*mapScale)/2}
 clampMap();applyMap();
}
function clampMap(){
 var r=mapRect(),sw=mapWorldW*mapScale,sh=mapWorldH*mapScale;
 /* v3.15: الخروج خارج السور بمسافة بسيطة (14% من عرض الشاشة) في كل الاتجاهات والزوايا لاستعراض المدينة من جميع الجوانب، وخلفية محيطية مموّهة بدل فراغ أسود */
 var mx=0,my=0; /* حدود السحب عند حافة الامتداد حول السور: لا فراغ أسود أو بني */
 mapTX=sw<=r.width?(r.width-sw)/2:Math.min(mx,Math.max(r.width-sw-mx,mapTX));
 mapTY=sh<=r.height?(r.height-sh)/2:Math.min(my,Math.max(r.height-sh-my,mapTY));
}
var tilesLoaded=false;
function ensureTiles(){
 if(tilesLoaded)return;tilesLoaded=true;
 var html='';
 for(var i=0;i<8;i++)html+='<img alt="" draggable="false" src="/img/map-v333-t'+i+'.webp?v=46" style="left:'+(i%2*50)+'%;top:'+(Math.floor(i/2)*25)+'%">'
 el('mapTiles').innerHTML=html;
}
function applyMap(){
 if(mapScale>1.7){ensureTiles();el('mapTiles').classList.add('on')}
 else el('mapTiles').classList.remove('on');
 el('mapWorld').style.setProperty('--inv',(1/mapScale).toFixed(3));
 el('mapWorld').style.transform='translate('+mapTX+'px,'+mapTY+'px) scale('+mapScale+')';
 window.__mapState={scale:mapScale,tx:mapTX,ty:mapTY,worldW:mapWorldW,worldH:mapWorldH,minScale:mapMinScale,maxScale:mapMaxScale,panRangeX:Math.max(0,mapWorldW*mapScale-mapRect().width),panRangeY:Math.max(0,mapWorldH*mapScale-mapRect().height),cityX:CITY_X,cityY:CITY_Y,cityW:CITY_W,cityH:CITY_H};
}
function zoomAt(cx,cy,factor){
 var next=Math.min(mapMaxScale,Math.max(mapMinScale,mapScale*factor));
 if(next===mapScale)return;
 var k=next/mapScale;
 mapTX=cx-(cx-mapTX)*k;mapTY=cy-(cy-mapTY)*k;mapScale=next;
 clampMap();applyMap();
}
function zoomStep(dir){
 var r=mapRect();
 zoomAt(r.width/2,r.height/2,dir>0?1.5:1/1.5);sfx('click');
}
function resetMap(){layoutMap(true);sfx('click')}
(function(){
 var wrap=el('mapWrap'),pointers=new Map(),lastPinch=0,lastX=0,lastY=0;
 wrap.addEventListener('pointerdown',function(e){
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  lastX=e.clientX;lastY=e.clientY;mapMoved=0;
  if(pointers.size===2){
   var pts=Array.from(pointers.values());
   lastPinch=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
  }
 });
 window.addEventListener('pointermove',function(e){
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  var r=mapRect();
  if(pointers.size===2){
   var pts=Array.from(pointers.values());
   var d=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
   if(lastPinch>0&&d>0){
    zoomAt((pts[0].x+pts[1].x)/2-r.left,(pts[0].y+pts[1].y)/2-r.top,d/lastPinch);
    mapMoved+=Math.abs(d-lastPinch);
   }
   lastPinch=d;
  }else if(pointers.size===1){
   var dx=e.clientX-lastX,dy=e.clientY-lastY;
   mapMoved+=Math.abs(dx)+Math.abs(dy);
   if(mapMoved>4){mapTX+=dx;mapTY+=dy;clampMap();applyMap()}
   lastX=e.clientX;lastY=e.clientY;
  }
 },{passive:true});
 function endPointer(e){pointers.delete(e.pointerId);if(pointers.size<2)lastPinch=0;if(mapMoved>10)mapDragEndAt=Date.now()}
 wrap.addEventListener('pointerup',function(e){
  var b=e.target&&e.target.closest?e.target.closest('[data-building]'):null;
  if(b&&mapMoved<=10)openBuilding(b.getAttribute('data-building'));
 });
 window.addEventListener('pointerup',endPointer);
 window.addEventListener('pointercancel',endPointer);
 /* السحب لا يفتح مبنى بالغلط: منع النقرة بعد حركة واضحة */
 wrap.addEventListener('click',function(e){
  if(mapMoved>10&&Date.now()-mapDragEndAt<150){e.stopPropagation();e.preventDefault()} mapMoved=0;
 },true);
 wrap.addEventListener('wheel',function(e){
  e.preventDefault();
  var r=mapRect();
  zoomAt(e.clientX-r.left,e.clientY-r.top,e.deltaY<0?1.15:1/1.15);
 },{passive:false});
 wrap.addEventListener('dblclick',function(e){
  var r=mapRect();
  if(mapScale>1.4)resetMap();else zoomAt(e.clientX-r.left,e.clientY-r.top,2.4);
 });
 window.addEventListener('resize',function(){layoutMap(false)});
 window.addEventListener('orientationchange',function(){setTimeout(function(){layoutMap(false)},80)});
})();

/* لغة كل لاعب: عربي افتراضيًا، وEnglish باختياره عند التسجيل أو من
   الإعدادات، محفوظة على السيرفر وفي الجهاز، مع RTL/LTR صحيح. */
var LANG=localStorage.getItem('dondaro_lang')||'ar';
var I18N={
'المهام':'Missions','العصابة':'The Gang','الأحداث':'Events','المتجر':'Shop','الصدارة':'Leaderboard',
'الخريطة':'Map','الموسيقى':'Music','كتم':'Mute','الدردشة':'Chat','مقتنياتي':'My Items',
'البريد':'Mail','الإعدادات':'Settings',
'لف الموبايل بالطول عشان تلعب براحتك':'Rotate your phone to portrait to play comfortably',
'من الصفر لعرش الدون — ابدأ يا زعيم':'From zero to the Don\\'s throne — start, Boss',
'اسم الزعيم':'Boss name','ابدأ اللعب':'Start Playing','اللغة':'Language',
'مهمة جديدة':'New Mission','النتيجة مش باينة قبل القرار يا زعيم.. اختار واتحمل عواقب اختيارك.':'The outcome is hidden before you decide, Boss.. choose and face the consequences.',
'تشغيل/كتم الموسيقى':'Play / mute music','تسجيل خروج / زعيم جديد':'Log out / new boss',
'قصر زعيم المافيا':'Mafia Boss Palace','منزل العائلة':'Family Home','نادي الدراجين':'Bikers Club',
'مجمع المرتزقة':'Mercenaries Compound','المستشفى':'Hospital','المرآب':'Garage','ميدان الرماية':'Shooting Range',
'برج الاتصالات':'Comms Tower','الكازينو':'Casino','البنك':'Bank','الميناء':'Port','قسم الشرطة':'Police Station','المحكمة':'Courthouse','القاضي فولكوف':'Judge Volkov','قاضي المحكمة':'Court Judge','الضابط دييجو':'Officer Diego','ضابط قسم الشرطة':'Police Station Officer',
'مستوى':'Level','الزعيم':'Boss','المسؤولون':'Staff','دخل المبنى':'Building income','في الساعة لكل مستوى':'per hour per level',
'الدخل بيتراكم لحد 120 دقيقة':'Income accumulates up to 120 minutes',
'طوّر لمستوى':'Upgrade to level','بدء التدريب':'Start Training',
'عندك':'You have','الفرد بـ':'each','العدد':'Count','الإجمالي':'Total','فرد بتكلفة':'men for','فلوسك':'your money',
'اكتب العدد قدام كل نوع عاوز تدربه، وبعدين دوس بدء التدريب مرة واحدة':'Enter a count for each type you want to train, then press Start Training once',

'منح مكافأة':'Grant Reward','مكافآت سابقة':'Previous rewards','الولاء والهيبة يزيدان مع كل مكافأة':'Loyalty and prestige grow with every reward',
'كارت':'Card','ارجع للخريطة':'Back to Map',
'رسالة من':'Message from','دوس هنا':'tap here','قرارك في':'Your decision on',
'العصابة والفرق':'Gang & Squads','جاهزين في مبناهم':'ready in their building','التحالفات':'Alliances',
'مفتوحة':'unlocked','مقفولة لحد مستوى 35':'locked until level 35','إنت مستوى':'you are level',

'مستنية قرارك':'awaiting your decision','حرارة الشرطة':'Police heat',
'الشرطة مركزة معاك، هدّي اللعب كام يوم':'Police are focused on you; lay low or pay a bribe in the shop',
'الشرطة بدأت تلاحظك':'Police are starting to notice you','الوضع هادي والشرطة مش واخدة بالها':'All quiet; police have not noticed you',
'تتفتح عند مستوى 35':'unlocks at level 35','مفتوحة، كوّن تحالفك':'unlocked, form your alliance',
'افتح المهمة الحالية':'Open current mission',


'لوحة الصدارة':'Leaderboard','لسه مفيش زعماء على اللوحة.':'No bosses on the board yet.','حدّث اللوحة':'Refresh board',
'دردشة العيلة':'Family Chat','افتح رسالة المهمة':'Open mission message',
'البوابة آمنة يا زعيم، والسور تحت عينينا.':'The gate is safe, Boss, and the wall is under our eyes.',
'اجتماعات الليلة جاهزة، وملفات الصفقات على مكتبك.':'Tonight\\'s meetings are ready, and the deal files are on your desk.',
'المستشفى جاهزة لأي طارئ، ما تقلقش على رجالتك.':'The hospital is ready for any emergency; do not worry about your men.',

'مقتنيات الزعيم':'Boss Possessions','التمن':'Price','هيبة':'prestige','القوة':'Power','الفلوس مش كفاية يا زعيم':'Not enough money, Boss','روح للمتجر':'Go to shop','شجرة مهارات':'Skill tree','اختار مهارة واحدة من الاتنين، والاختيار يثبت أسلوب الشخصية ويغير حواراتها ونتائجها.':'Choose one of two skills; the choice locks the character style and changes dialogue and results.','مملوك':'Owned','اشتري بـ':'Buy for',
'ساعة الدهب':'Gold Watch','ساعة دهب خالص على معصم الزعيم، الوقت نفسه بيحترمه':'A solid gold watch on the Boss\\'s wrist; time itself respects him',
'المسدس الذهبي وخاتم العيلة':'Golden Pistol & Family Ring','مسدس مطلي بالدهب وخاتم العيلة، رمز السلطة والولاء':'A gold-plated pistol and the family ring, symbol of power and loyalty',
'الحصان العربي الأصيل':'Purebred Arabian Horse','حصان عربي أسود أصيل بسرج مدهّب في ساحة القصر':'A black purebred Arabian horse with a gilded saddle in the palace yard',
'أسد القصر':'Palace Lion','أسد مهيب رابض قدام القصر، محدش يقرب من البوابة':'A majestic lion crouched before the palace; nobody nears the gate',
'السيارة المصفحة':'Armored Car','سيارة فاخرة مصفحة ضد الرصاص، موكب الزعيم الرسمي':'A luxury bulletproof car, the Boss\\'s official motorcade',
'الهليكوبتر':'Helicopter','هليكوبتر خاصة للتنقل فوق المدينة والهروب السريع':'A private helicopter to move over the city and escape fast',
'اليخت الخاص':'Private Yacht','يخت فاخر لاجتماعات البحر بعيد عن عيون الشرطة':'A luxury yacht for sea meetings away from police eyes',
'الطيارة الخاصة':'Private Plane','طيارة خاصة بشعار العيلة، الزعيم يسافر كملك':'A private plane with the family crest; the Boss travels like a king',
'الحراس':'Guards',
'دراجون هجوميون':'Attack Bikers','الدراجين':'Bikers','قناصة مرتزقة':'Mercenary Snipers','المرتزقة':'Mercenaries',

'القناصة':'Snipers','حراس الميناء':'Port Guards','مشغلو الاتصالات':'Comms Operators','هاكر مساعد':'Assistant Hacker',


'الزعيم دون أدريان':'Don Adrian','روكو':'Roco','فيكتور الذئب':'Victor the Wolf',
'الدكتورة صوفيا':'Dr. Sofia','كايرو':'Cairo','أناستازيا':'Anastasia','زيرو':'Zero','فاليريا':'Valeria',
'ماركو':'Marco','فيفيان كروس':'Vivian Cross','كلارا مينديز':'Clara Mendez','فيني':'Vinny','برونو كوستا':'Bruno Costa','الشيف':'The Chef',
'الحكيم':'The Wise Man','ميا':'Mia','المحامي':'The Lawyer',
'زعيم العائلة':'Family Boss','زعيم الدراجين':'Bikers Leader',
'قائد المرتزقة':'Mercenaries Commander','طبيبة المستشفى':'Hospital Doctor','سائق الهروب':'Getaway Driver',
'مدربة القناصة':'Sniper Trainer','الهاكر':'The Hacker','مديرة الكازينو':'Casino Manager','مدير البنك':'Bank Manager',
'سكرتيرة الزعيم':'Boss Secretary','الممرضة':'The Nurse','مسؤول الميناء والبوابة':'Port & Gate Officer',
'حارس البوابة':'Gate Guard','شيف صالة الطعام':'Dining Hall Chef','مسؤول الميناء':'Port Officer',
'حازم وهادئ، كلمته قانون في المدينة.':'Firm and calm; his word is law in the city.',

'جريء ومندفع، صوت موتوسيكلاته يسبقه.':'Bold and impulsive; his motorcycles\\' roar arrives before him.',
'بارد ودقيق، لا يعرف غير التنفيذ.':'Cold and precise; knows only execution.',
'هادئة وحاسمة، تنقذ الرجالة تحت النار.':'Calm and decisive; saves the men under fire.',
'سريع وذكي، يعرف كل أزقة المدينة.':'Fast and smart; knows every alley in the city.',
'صبورة وقاتلة الدقة، لا تخطئ هدفها.':'Patient and deadly accurate; never misses her target.',
'غامض وعبقري، يسمع كل أسرار المدينة.':'Mysterious genius; hears every secret in the city.',
'أنيقة وحادة، تقرأ الزباين كالكتاب.':'Elegant and sharp; reads clients like a book.',
'هادئ ودقيق، يحفظ فلوس العائلة كسرّه.':'Calm and precise; guards the family money like his own secret.',
'ذكية ومنظمة، تدير اجتماعات وصفقات العائلة.':'Smart and organized; runs the family meetings and deals.',
'حنونة وسريعة، ترعى رجالة العائلة في المستشفى.':'Kind and quick; cares for the family men in hospital.',
'يقظ ومخلص، عينه على السور والميناء دائمًا.':'Alert and loyal; his eyes are always on the wall and port.',
'قوي وصامت، لا يمر أحد من البوابة دون إذنه.':'Strong and silent; nobody passes the gate without his permission.',
'فنان في مطبخه، مائدته تجمع العائلة والضيوف.':'An artist in his kitchen; his table gathers family and guests.',
'الزقاق الأول':'The First Alley','اجتماع الليلة':'Tonight\\'s Meeting','الحكيم وسط الحرب':'The Wise Man in War',
'خيانة من الداخل':'Betrayal from Within','تفاوض على الميزان':'Negotiation on the Scale','هجوم على القصر':'Attack on the Palace',
'إنقاذ من المستشفى':'Rescue from the Hospital','صفقة الكازينو':'The Casino Deal','محاكمة القاضي':'The Judge\\'s Trial',
'يا زعيم، لقينا زقاق فاضي ينفع بداية. نبدأ منه ولا ندور على مكان أقوى؟':'Boss, we found an empty alley to start from. Begin there or look for a stronger place?',
'عندك اجتماع مع تاجر مهم الليلة. أجهز الحراسة ولا أخليها سرية؟':'You have a meeting with an important dealer tonight. Prepare guards or keep it secret?',
'الحرب بتكبر يا زعيم. اسمع نصيحتي قبل ما تتحرك.':'The war is growing, Boss. Hear my advice before you move.',
'يا زعيم، فيه واحد من رجالتنا بيقابل عيلة منافسة في السر. أواجهه بالدليل ولا نراقبه بصمت؟':'Boss, one of our men is secretly meeting a rival family. Confront him with proof or watch him silently?',
'العيلة المنافسة عاوزة تقعد على الترابيزة وتقسم الأحياء. نتفاوض من قوة ولا نفرض شروطنا؟':'The rival family wants to sit at the table and split the districts. Negotiate from strength or impose our terms?',
'يا زعيم، عربيات غريبة بتلف حوالين السور. نهاجمهم بره ولا نستناهم جوه ونعملهم كمين؟':'Boss, strange cars are circling the wall. Attack them outside or wait inside and ambush them?',
'واحد من رجالتنا محجوز في مستشفى المدينة والشرطة حاطة عينها عليه. نهرّبه الليلة ولا نسيبه لحد ما يخف؟':'One of our men is held in the city hospital under police watch. Smuggle him out tonight or leave him until he heals?',
'رجل أعمال عاوز يشتري حصة في الكازينو بمبلغ كبير. نبيع حصة ولا نرفض ونفضل أصحاب المكان كله؟':'A businessman wants to buy a share in the casino for a large sum. Sell a share or refuse and keep it all?',
'القاضي الجديد بيجهز ملف ضدنا يا زعيم. نوصل له برسالة ولا نلعبها قانوني ونكسب القضية؟':'The new judge is preparing a case against us, Boss. Send him a message or play it legal and win?',
'يا زعيم، اللي جايين على القصر دول أهل الحكيم طالبين الثأر. نهاجمهم بره ولا نعملهم كمين جوه؟':'Boss, those coming for the palace are the Wise Man\\'s family seeking revenge. Attack outside or ambush inside?',
'العيلة المنافسة سمعت إنك سامحت رجالتك، وجاية تتفاوض باحترام. نتفاوض من قوة ولا نفرض شروطنا؟':'The rival family heard you forgave your men and comes to negotiate with respect. Negotiate from strength or impose our terms?',
'نبدأ من الزقاق':'Start from the alley','ندور على الأقوى':'Look for stronger','جهزي الحراسة':'Prepare guards','خليها سرية':'Keep it secret',
'أقبل النصيحة':'Accept advice','أرفض النصيحة':'Refuse advice','أقتله':'Kill him',
'واجهه بالدليل':'Confront with proof','راقبه بصمت':'Watch silently','سامحه وادفع نصيبه':'Forgive and pay his share',
'نتفاوض من قوة':'Negotiate from strength','نفرض شروطنا':'Impose our terms','نرفض القعدة':'Refuse the meeting',
'نهاجمهم بره':'Attack outside','كمين جوه السور':'Ambush inside the wall','نهرّبه الليلة':'Smuggle him tonight','نسيبه يخف':'Leave him to heal',
'نبيع حصة':'Sell a share','نرفض ونكبر لوحدنا':'Refuse and grow alone','نوصل له برسالة':'Send him a message','نلعبها قانوني':'Play it legal',
'فيرونا نوار':'Verona Noir',
'أهلًا بيك يا زعيم، المدينة بقت بتاعتك':'Welcome, Boss, the city is yours','تمام يا زعيم':'Done, Boss',
'حصلت مشكلة':'Something went wrong','الفلوس مش كفاية':'Not enough money','دخل متراكم':'Accumulated income',
'بقى مستوى':'reached level','اتحفظت اللغة: العربية':'Language saved: Arabic',
'تكبير الخريطة':'Zoom in','تصغير الخريطة':'Zoom out','إعادة ضبط الخريطة':'Reset map',
'دوس تشغيل الموسيقى تاني يا زعيم':'Press play music again, Boss',
'مقتنياتك فاضية لسه يا زعيم.':'Your possessions are empty yet, Boss.',
'اشتري أول مقتنى من المتجر، وهينزل هنا مستوى 1 وتطوّره بعد كده بالهيبة بس.':'Buy your first item from the shop; it will appear here at level 1 and you upgrade it later for prestige only.',
'مقتنيات الزعيم للشراء':'Boss possessions for sale','اشتريها من هنا وتنزل في مقتنياتك مستوى 1':'Buy here and it lands in your possessions at level 1',
'في مقتنياتك مستوى':'In your possessions, level','التطوير لمستوى':'Upgrade to level','طوّر بـ':'Upgrade for','أعلى مستوى':'Max level',
'اشتري من المتجر':'Buy from the shop','ترقية':'Promote','مهمة خاصة':'Special Mission','حوار':'Dialogue','حوار مع':'Dialogue with',
'الدخل':'Income','الدخل المتراكم':'Accumulated income','طلبات التوظيف':'Job Applications','متقدم جديد كل فترة، والقرار قرارك يا زعيم':'A new applicant every so often; the decision is yours, Boss',
'مقدم على وظيفة':'Applying for the job of','المهارة':'Skill','الولاء':'Loyalty','مرتب التعيين':'Hiring salary',
'قبول':'Accept','رفض':'Reject','وظيفة':'Job','عندك':'You have','المتقدم اللي بعده بعد':'Next applicant in','دقيقة':'minutes',
'ولاء العيلة':'Family loyalty','طلبات توظيف مستنية قرارك':'Job applications awaiting your decision',
'حارس':'Guard','قناص':'Sniper','حارس ميناء':'Port Guard','مشغل اتصالات':'Comms Operator','هاكر':'Hacker',
'إيطالي':'Italian','إيطالية':'Italian','إسباني':'Spanish','إسبانية':'Spanish','برتغالي':'Portuguese','برتغالية':'Portuguese','روسي':'Russian','روسية':'Russian',
'يا زعيم، الأجواء بتتغير في المدينة.. تأمرني بإيه النهاردة؟':'Boss, the mood in the city is shifting.. what are your orders today?',
'خليك حاسم وجاهز':'Stay decisive and ready','دلني على مكسب سريع':'Show me a quick gain','هدّي الأجواء حوالينا':'Calm things around us',
'من':'of','التحالفات مفتوحة':'alliances unlocked','تقدم السيناريوهات محفوظ على السيرفر.':'Scenario progress is saved on the server.'
};
var I18N_KEYS=Object.keys(I18N).sort(function(a,b){return b.length-a.length});
function trText(t){
 if(LANG!=='en'||!t)return t;
 var out=t;
 for(var i=0;i<I18N_KEYS.length;i++){
  if(out.indexOf(I18N_KEYS[i])>=0)out=out.split(I18N_KEYS[i]).join(I18N[I18N_KEYS[i]]);
 }
 return out.replace(/[٠-٩]/g,function(d){return '٠١٢٣٤٥٦٧٨٩'.indexOf(d)});
}
var i18nObserver=null;
function translateDom(){
 if(LANG!=='en')return;
 if(i18nObserver)i18nObserver.disconnect();
 var walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 var nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 nodes.forEach(function(n){var v=trText(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v});
 document.querySelectorAll('[placeholder],[title],[aria-label]').forEach(function(e){
  ['placeholder','title','aria-label'].forEach(function(a){
   if(e.getAttribute(a))e.setAttribute(a,trText(e.getAttribute(a)));
  });
 });
 if(i18nObserver)i18nObserver.observe(document.body,{childList:true,subtree:true,characterData:true});
}
function applyLang(lang,save){
 LANG=(lang==='en')?'en':'ar';
 localStorage.setItem('dondaro_lang',LANG);
 document.documentElement.lang=LANG;
 document.documentElement.dir=(LANG==='ar')?'rtl':'ltr';
 var sel=el('regLang');if(sel)sel.value=LANG;
 if(LANG==='en'){
  translateDom();
  if(!i18nObserver){
   i18nObserver=new MutationObserver(function(){translateDom()});
   i18nObserver.observe(document.body,{childList:true,subtree:true,characterData:true});
  }
 }
 if(save&&tok&&player){
  act('/api/language',{lang:LANG},'click').then(function(){
   if(LANG==='ar')location.reload();
  });
 }else if(save&&LANG==='ar'){
  location.reload();
 }
}
function setLang(lang){applyLang(lang,true)}

/* أجواء الخريطة: مدينة واحدة (فيرونا نوار) وأجواء نهارية فقط بقرار محمد؛
   لا توقيت مدينة ولا موقع جغرافي. */
function ambienceForHour(h){return 'day'}
function applyAmbience(){
 var mode=ambienceForHour(new Date().getHours());
 document.body.setAttribute('data-ambience',mode);
 window.__ambience={mode:mode,hour:new Date().getHours(),source:'single-city'};
}
/* واجهة الافتتاح المعتمدة 01f + تنسيق واجهة لعبة عالمية:
   سواد كامل بلا أيقونة، انبثاق سريع 7.5 ثانية (عربية، حراسة، سكرتيرة،
   زعيم، لوجو) بموسيقى هادية، تحميل حقيقي بنسبة من الأصول، قائمة رئيسية
   بأزرار فعلية، و«الساحة الصامتة» تبدأ مع بداية اللعبة/أول لمسة. */
var INTRO_SCENE_MS=7500;
var introFinished=false,introSceneDone=false,introCoreReady=false,introTimers=[],introPctShown=0;
var introAssets={video:0,map:0,icon:0,audio:0};
var introFailed={};
var introAssetTimers={};
var introAssetTimeoutMs={video:15000,map:8000,icon:8000,audio:8000};
var introWeights={video:50,map:30,icon:10,audio:10};
function introSetStatus(msg){var st=el('introStatus');if(st)st.textContent=msg}
function introClearAssetTimer(key){
 if(introAssetTimers[key]){clearTimeout(introAssetTimers[key]);delete introAssetTimers[key]}
}
function introArmAssetTimeout(key){
 introClearAssetTimer(key);
 introAssetTimers[key]=setTimeout(function(){
  delete introAssetTimers[key];
  if(introFinished||introAssets[key]>=1||introFailed[key])return;
  var names={video:'مشهد الافتتاح',map:'الخريطة',icon:'أيقونة اللعبة',audio:'موسيقى الافتتاح'};
  if(key==='video'){var ov=el('introOverlay');if(ov)ov.classList.add('fallback')}
  introAssetFail(key,'تعذّر تحميل '+names[key]+'، تقدر تعيد المحاولة أو تتخطى.');
 },introAssetTimeoutMs[key]||8000);
 introTimers.push(introAssetTimers[key]);
}
function introCalcPct(){
 var pct=0;
 for(var k in introWeights){
  if(introFailed[k])continue; /* الفشل لا يُحسب موردًا مكتملًا أبدًا */
  pct+=introWeights[k]*Math.max(0,Math.min(1,introAssets[k]||0));
 }
 return Math.round(pct);
}
function introSetPct(){
 var pct=introCalcPct();introPctShown=pct;
 var bar=el('introBar'),wrap=el('introBarWrap'),lbl=el('introPct');
 if(bar)bar.style.width=pct+'%';
 if(wrap)wrap.setAttribute('aria-valuenow',String(pct));
 if(lbl)lbl.textContent=pct+'%';
 introCoreReady=(pct>=100&&!Object.keys(introFailed).length);
 introMaybeReady();
 return pct;
}
function introAssetOk(key,value){
 delete introFailed[key];
 if((value===undefined?1:value)>=1)introClearAssetTimer(key);
 introAssets[key]=Math.max(introAssets[key]||0,Math.max(0,Math.min(1,value===undefined?1:value)));
 if(!Object.keys(introFailed).length){
  var ov=el('introOverlay'),err=el('introError');
  if(ov)ov.classList.remove('error');
  if(err)err.textContent='';
  introSetStatus(introCalcPct()>=100?'كل حاجة جاهزة يا زعيم 👑':'بنجهّز المشهد والخريطة والموسيقى…');
 }
 return introSetPct();
}
function introAssetFail(key,msg){
 introClearAssetTimer(key);
 introFailed[key]=msg||key;
 introSetStatus(key==='map'?'في مشكلة في تحميل الخريطة.':'في مشكلة في تحميل أحد موارد الافتتاح.');
 introAssets[key]=0; /* لا نسبة نجاح لمورد فاشل */
 var pct=introSetPct();
 introError(msg||'تعذّر تحميل أحد موارد الافتتاح، تقدر تعيد المحاولة.');
 return pct;
}
function introMaybeReady(){
 var ov=el('introOverlay');if(!ov||introFinished)return;
 var ready=!!(introSceneDone&&introCoreReady);
 ov.classList.toggle('ready',ready);
 if(ready)ov.classList.remove('loading');
 ['introStart','introContinue'].forEach(function(id){
  var b=el(id);if(b)b.disabled=!ready;
 });
}
function introShowReady(){introSceneDone=true;introMaybeReady()}
function introError(msg){
 var ov=el('introOverlay'),err=el('introError');
 if(err)err.textContent=msg;
 if(ov)ov.classList.add('error');
 if(window.console)console.warn('[DONDARO intro]',msg);
}
function introSoundLabel(){
 var b=el('introSound');if(b)b.textContent=musicWanted?'🔊 الصوت':'🔇 مكتوم';
}
function introToggleSound(){
 musicWanted=!musicWanted;
 try{localStorage.setItem('dondaro_music_wanted',musicWanted?'1':'0')}catch(e){}
 var vid=el('introVideo');
 if(!musicWanted){
  if(vid)vid.muted=true;
  if(bgMusic){bgMusic.pause()}musicOn=false;disarmMusicStart();setMusicLabel();
 }else{
  if(vid&&!introFinished){vid.muted=false;vid.volume=0.85}
 }
 introSoundLabel();
}
function introLoadImage(key,url){
 var im=new Image();
 introArmAssetTimeout(key);
 im.onload=function(){introAssetOk(key,1)};
 im.onerror=function(){introAssetFail(key,key==='map'?'تعذّر تحميل الخريطة، تقدر تعيد المحاولة أو تتخطى.':'تعذّر تحميل أيقونة اللعبة، تقدر تعيد المحاولة.')};
 im.src=url;
 return im;
}
function introLoadAudio(){
 var au=new Audio('/audio/silent-square.mp3?v=337');au.preload='metadata';
 introArmAssetTimeout('audio');
 au.addEventListener('loadedmetadata',function(){introAssetOk('audio',1)});
 au.addEventListener('error',function(){introAssetFail('audio','تعذّر تحميل موسيقى الافتتاح، تقدر تعيد المحاولة.')});
 if(au.load)au.load();
 return au;
}
function introRetry(){
 var failed=Object.keys(introFailed);
 var ov=el('introOverlay'),vid=el('introVideo');
 if(ov)ov.classList.remove('error','fallback');
 var err=el('introError');if(err)err.textContent='';
 introSetStatus('بنجهّز المشهد والخريطة والموسيقى…');
 if(!failed.length&&navigator.onLine===false){
  introError('الاتصال مقطوع دلوقتي، وصّل النت وحاول تاني يا زعيم.');return;
 }
 failed.forEach(function(key){
  delete introFailed[key];introAssets[key]=0;
  if(key==='video'&&vid){introArmAssetTimeout('video');vid.load();introPlayVideo()}
  else if(key==='map')introLoadImage('map','/img/map-v333-lo.webp?v=46');
  else if(key==='icon')introLoadImage('icon','/img/icon.webp?v=28');
  else if(key==='audio')introLoadAudio();
 });
 introSetPct();
}
function introOpenSettings(){finishIntro();openPanel('settingsPanel')}
function finishIntro(){
 if(introFinished)return;introFinished=true;
 introTimers.forEach(clearTimeout);introTimers.forEach(clearInterval);
 Object.keys(introAssetTimers).forEach(introClearAssetTimer);
 var ov=el('introOverlay'),vid=el('introVideo');
 ['introStart','introContinue','introSkip'].forEach(function(id){var b=el(id);if(b)b.disabled=true});
 if(vid){try{vid.pause()}catch(e){}}
 if(ov){ov.classList.add('done');setTimeout(function(){if(ov.parentNode)ov.parentNode.removeChild(ov)},650)}
 if(musicWanted){
  var music=ensureBgMusic();music.volume=0;startMusic(true);
  var step=0,fade=setInterval(function(){
   step++;music.volume=Math.min(0.35,step*0.035);
   if(step>=10)clearInterval(fade);
  },120);
 }
}
function introPlayVideo(){
 var ov=el('introOverlay'),vid=el('introVideo');if(!vid)return;
 vid.muted=!musicWanted;vid.volume=0.85;
 var pr;try{pr=vid.play()}catch(e){pr=Promise.reject(e)}
 if(pr&&pr.catch)pr.catch(function(){
  vid.muted=true;
  var p2;try{p2=vid.play()}catch(e){p2=null}
  if(p2&&p2.catch)p2.catch(function(){
   if(ov)ov.classList.add('fallback');
   introAssetFail('video','تعذّر تشغيل مشهد الافتتاح، تقدر تعيد المحاولة أو تتخطى.');
  });
  var unmute=function(){
   document.removeEventListener('pointerdown',unmute,true);
   if(!introFinished&&musicWanted&&vid.muted){vid.muted=false;vid.volume=0.85}
  };
  document.addEventListener('pointerdown',unmute,true);
 });
}
function startIntro(){
 var ov=el('introOverlay'),vid=el('introVideo');
 try{
  var pref=localStorage.getItem('dondaro_music_wanted');
  if(pref==='0')musicWanted=false;
 }catch(e){}
 introSoundLabel();
 if(!ov||!vid){if(musicWanted)startMusic(true);return}
 if(tok){var c=el('introContinue');if(c)c.style.display=''}
 introArmAssetTimeout('video');
 vid.addEventListener('loadeddata',function(){ov.classList.add('video-visible');introAssetOk('video',0.25)});
 vid.addEventListener('canplay',function(){ov.classList.add('video-visible');introAssetOk('video',0.75)});
 vid.addEventListener('progress',function(){
  try{
   if(vid.buffered.length&&vid.duration){
    ov.classList.add('video-visible');
    introAssetOk('video',vid.buffered.end(vid.buffered.length-1)/vid.duration);
   }
  }catch(e){}
 });
 vid.addEventListener('canplaythrough',function(){ov.classList.add('video-visible');introAssetOk('video',1)});
 vid.addEventListener('ended',introShowReady);
 vid.addEventListener('error',function(){
  ov.classList.add('fallback');
  introAssetFail('video','مشهد الافتتاح مش متاح دلوقتي، تقدر تعيد المحاولة أو تتخطى.');
 },true);
 introLoadImage('map','/img/map-v333-lo.webp?v=46');
 introLoadImage('icon','/img/icon.webp?v=28');
 introLoadAudio();
 window.addEventListener('offline',function(){introError('الاتصال مقطوع دلوقتي، وصّل النت وحاول تاني يا زعيم.')});
 document.addEventListener('visibilitychange',function(){
  if(introFinished)return;
  if(document.hidden){try{vid.pause()}catch(e){}}
  else introPlayVideo();
 });
 var weak=false;
 try{weak=window.matchMedia('(prefers-reduced-motion: reduce)').matches||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=2)}catch(e){}
 if(weak){
  vid.addEventListener('loadedmetadata',function(){try{vid.currentTime=Math.min(7.4,vid.duration||7.4);vid.pause()}catch(e){}});
 }else{
  introPlayVideo();
 }
 /* المشهد المعتمد 7.5 ثانية بالضبط، لا 5.8 */
 introTimers.push(setTimeout(introShowReady,INTRO_SCENE_MS));
 /* أمان: بعد 12 ثانية تظهر حالة الخطأ وإعادة المحاولة، من غير اعتبار الفشل نجاحًا */
 introTimers.push(setTimeout(function(){
  if(!introCoreReady)introError('التحميل أخد وقت أطول من المعتاد، تقدر تعيد المحاولة أو تتخطى.');
 },12000));
 introSetPct();
}

buildActors();
layoutMap(true);
applyAmbience();
applyLang(LANG,false);
startIntro();
var googleResult=new URLSearchParams(location.search).get('google');
if(googleResult)history.replaceState(null,'',location.pathname);
api('/api/state').then(function(p){
 show(p);
 if(googleResult==='linked')setMsg('اتربط حساب Google بتقدمك يا زعيم 👑');
 else if(googleResult==='login')setMsg('أهلًا بعودتك يا زعيم 👑');
}).catch(function(){
 localStorage.removeItem('dondaro_token');tok=null;
 el('loginOverlay').classList.add('open');
 if(googleResult==='setup-needed')alert('ربط Google لسه محتاج إعداد OAuth من محمد');
 else if(googleResult==='error')alert('ما كملش ربط/دخول Google، جرّب تاني يا زعيم');
});
</script>
</body>
</html>
`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const kv = kvOf(env);
    const db = dbOf(env);

    if (path === "/" || path === "/index.html") {
      if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
      const etag = '"dondaro-v50-intro-integration"';
      if (request.headers.get("If-None-Match") === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-cache" } });
      }
      return new Response(HTML, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", ETag: etag },
      });
    }

    if (path === "/api/health") {
      if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
      return json({
        ok: true,
        game: "DONDARO",
        version: "cloudflare-v3.40-collectibles-full-images-name-level",
        storage: db ? "ok" : "missing",
      });
    }

    if (path === "/video/intro-calm.mp4") {
      if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
      return handleIntroVideo(kv, request);
    }
    if (path === "/audio/silent-square.mp3" || path === "/audio/horror-gunfire.mp3") {
      if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
      return handleAudio(kv, path === "/audio/silent-square.mp3" ? "audio:silent-square" : "audio:horror-gunfire");
    }
    const HUMAN_MODEL_KEYS = {
      "/models/citizen-male.glb": "model:citizen-male",
      "/models/mafia-boss.glb": "model:mafia-boss",
      "/models/guard-overcoat.glb": "model:guard-overcoat",
      "/models/navy-suit.glb": "model:navy-suit",
    };
    if (HUMAN_MODEL_KEYS[path]) {
      if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
      if (!kv) return storageMissing();
      const modelKey = HUMAN_MODEL_KEYS[path];
      let buf = await kv.get(modelKey, { type: "arrayBuffer" });
      if (!buf) {
        const parts = [];
        for (let i = 0; i < 40; i++) {
          const part = await kv.get(modelKey + ":" + i, { type: "arrayBuffer" });
          if (!part) break;
          parts.push(new Uint8Array(part));
        }
        if (parts.length) {
          const joined = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
          let off = 0;
          for (const part of parts) { joined.set(part, off); off += part.length; }
          buf = joined.buffer;
        }
      }
      if (!buf) return errorJson("النموذج لسه ما اترفعش على التخزين", 404);
      return new Response(buf, {
        headers: { "Content-Type": "model/gltf-binary", "Content-Length": String(buf.byteLength),
          "Cache-Control": "public, max-age=31536000, immutable" },
      });
    }
    if (path.startsWith("/img/")) {
      if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
      return handleImage(kv, path);
    }

    if (path === "/auth/google/callback") {
      if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
      if (!db) return storageMissing();
      try { return await googleCallback(request, db, env); }
      catch { return new Response(null, { status: 302, headers: { Location: "/?google=error" } }); }
    }
    if (path === "/api/auth/google/login-start" || path === "/api/auth/google/link-start" ||
        path === "/api/auth/google/unlink" || path === "/api/auth/logout") {
      if (request.method !== "POST") return errorJson("الطريقة غير مسموحة", 405);
      if (!db) return storageMissing();
      try {
        if (path === "/api/auth/google/login-start") return await googleStart(request, db, env, "login", null);
        const auth = await authPlayer(request, db);
        if (!auth) return errorJson("غير مصرح: سجّل الدخول أولًا", 401);
        if (path === "/api/auth/google/link-start") return await googleStart(request, db, env, "link", auth.token);
        await ensureAuthSchema(db);
        if (path === "/api/auth/google/unlink") {
          await db.prepare("UPDATE players SET google_sub=NULL,google_email=NULL WHERE token=?").bind(auth.token).run();
          return json({ ok: true, google_linked: false });
        }
        // تسجيل الخروج يُبطل كل جلسات اللاعب ويدوّر رمز اللاعب نفسه،
        // فلا يبقى الرمز القديم (Bearer أو محلي) وسيلة دخول بعد الخروج.
        // العودة تكون بتسجيل الدخول بـGoogle إن كان الحساب مربوطًا.
        await db.prepare("DELETE FROM sessions WHERE player_token = ?").bind(auth.token).run();
        await db.prepare("DELETE FROM oauth_states WHERE player_token = ?").bind(auth.token).run();
        await db.prepare("UPDATE players SET token=? WHERE token=?").bind(randomHex(24), auth.token).run();
        return new Response(JSON.stringify({ ok: true }), { headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Set-Cookie": "dondaro_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" } });
      } catch { return errorJson("حصلت مشكلة في السيرفر، جرّب تاني", 500); }
    }

    const isStorageApi =
      path === "/api/register" ||
      path === "/api/state" ||
      path === "/api/upgrade" ||
      path === "/api/train" || path === "/api/dispatch" || path === "/api/dispatch-claim" ||
      path === "/api/applicant" ||
      path === "/api/scenario" ||
      path === "/api/chapter-mission" ||
      path === "/api/challenge" ||
      path === "/api/collect" ||
      path === "/api/bribe" ||
      path === "/api/buy-item" ||
      path === "/api/upgrade-item" ||
      path === "/api/reward" ||
      path === "/api/language" ||
      path === "/api/char-dialogue" ||
      path === "/api/level-dialogue" ||
      path === "/api/char-mission" ||
      path === "/api/promote" ||
      path === "/api/upgrade-skill" ||
      path === "/api/leaderboard";
    if (!isStorageApi) return errorJson("المسار غير موجود", 404);
    if (!db) return storageMissing();

    try {
      if (path === "/api/register") {
        if (request.method !== "POST") return errorJson("الطريقة غير مسموحة", 405);
        return await handleRegister(request, db);
      }
      if (path === "/api/state") {
        if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
        const auth = await authPlayer(request, db);
        if (!auth) return errorJson("غير مصرح: سجّل الدخول أولًا", 401);
        // إعادة فتح اللعبة تسوّي الدخل فورًا وتضيفه للفلوس، بلا انتظار
        // دورة المزامنة وبلا زر جمع. الحفظ مشروط برقم النسخة، فطلب
        // متزامن خاسر لا يضيف الدخل مرة ثانية؛ نعيد قراءة الفائز.
        const player = normalizePlayerColumns(auth.player);
        const state = player.state;
        const settlement = settleIncome(state, Math.floor(Date.now() / 1000));
        player.money += settlement.gain;
        player.state = state;
        const generatedBefore = JSON.stringify(state.chapter || {});
        const view = pub(player);
        const generatedChanged = JSON.stringify(state.chapter || {}) !== generatedBefore;
        if (settlement.changed || generatedChanged) {
          const saved = await savePlayer(db, auth.token, player, player.version);
          if (!saved.ok) {
            if (saved.code !== "version_conflict") return saveFailureResponse(saved);
            const fresh = await authPlayer(request, db);
            if (!fresh) return errorJson("غير مصرح: سجّل الدخول أولًا", 401);
            return json(pub(fresh.player));
          }
        }
        return json(view);
      }
      if (path === "/api/leaderboard") {
        if (request.method !== "GET") return errorJson("الطريقة غير مسموحة", 405);
        const { results } = await db
          .prepare("SELECT name, city, level, prestige FROM players ORDER BY prestige DESC, level DESC LIMIT ?")
          .bind(LEADERBOARD_RETURN)
          .all();
        return json((results || []).map((r) => ({ ...r, city: CITY })));
      }
      // upgrade / train / scenario / collect
      if (request.method !== "POST") return errorJson("الطريقة غير مسموحة", 405);
      return await handleAction(request, db, path);
    } catch (err) {
      return errorJson("حصلت مشكلة في السيرفر، جرّب تاني", 500);
    }
  },
};
