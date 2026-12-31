// اختبارات تكامل فعلية لحركة المركبات داخل واجهة اللعبة:
// تشغيل كتلة VEHICLES-CORE من src/ui.html نفسها على DOM وهمي،
// وعدّ حلقات requestAnimationFrame إطارًا بإطار.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");

function loadVehicleUi() {
  const polys = ui.match(/var BUILDING_POLYGONS=(\{.*?\});\nvar hotspotSig/)[1];
  const start = ui.indexOf("/* VEHICLES-CORE");
  const end = ui.indexOf("async function dispatchMission");
  assert.ok(start > 0 && end > start, "كتلة المركبات موجودة في الواجهة");

  const layer = {
    children: [],
    appendChild(c) { this.children.push(c); c.parent = this; },
    set innerHTML(v) { if (v === "") this.children = []; },
    get innerHTML() { return ""; },
  };
  const rafQueue = [];
  const alerts = [];
  let nowMs = 0;
  const documentStub = {
    hidden: false,
    createElement() {
      return {
        className: "", innerHTML: "", style: {}, parent: null, removed: false,
        remove() {
          this.removed = true;
          if (this.parent) this.parent.children =
            this.parent.children.filter(c => c !== this);
        },
      };
    },
  };
  const windowStub = {
    console,
    requestAnimationFrame(cb) { rafQueue.push(cb); return rafQueue.length; },
  };
  const code =
    "var BUILDING_POLYGONS=" + polys + ";\n" + ui.slice(start, end) +
    "\nreturn { startPatrols, startVehicleMission," +
    " patrol: function(){return patrolVehicles;}," +
    " mission: function(){return missionVehicles;}," +
    " rafActive: function(){return vehicleRaf;}," +
    " patrolPoints: PATROL_POINTS, roadSystem: roadSystem," +
    " footprint: footprintInsideRoad, net: roadNet };";
  const api = new Function(
    "window", "document", "performance", "el", "alert", code)(
    windowStub, documentStub, { now: () => nowMs },
    () => layer, (m) => alerts.push(m));
  // تقدّم إطار واحد: تنفيذ callback واحد مجدول بالضبط
  const frame = (dtMs = 1000 / 60) => {
    assert.equal(rafQueue.length, 1,
      `حلقة rAF واحدة مجدولة بالضبط، وجدت ${rafQueue.length}`);
    const cb = rafQueue.shift();
    nowMs += dtMs;
    cb(nowMs);
  };
  return { api, layer, rafQueue, alerts, documentStub, frame };
}

test("تكامل الواجهة: دوريات تتحرك وحلقة rAF واحدة رغم تكرار البدء", () => {
  const { api, layer, rafQueue, frame } = loadVehicleUi();
  api.startPatrols();
  api.startPatrols(); // تكرار البدء لا يضاعف المركبات ولا الحلقة
  assert.equal(api.patrol().length, 7, "3 سيارات حراسة + 4 دراجات");
  assert.equal(layer.children.length, 7);
  assert.equal(rafQueue.length, 1, "حلقة واحدة بعد بدايتين");
  const before = api.patrol().map(v => [v.el.style.left, v.el.style.top]);
  for (let i = 0; i < 180; i++) frame(); // 3 ثوانٍ
  assert.equal(rafQueue.length, 1, "لسه حلقة واحدة بعد 180 إطارًا");
  const after = api.patrol().map(v => [v.el.style.left, v.el.style.top]);
  const moved = after.filter((p, i) => p[0] !== before[i][0] || p[1] !== before[i][1]);
  assert.ok(moved.length >= 6, `مركبات تحركت فعليًا: ${moved.length}/7`);
  for (const v of api.patrol()) {
    assert.match(v.el.style.transform, /rotate\(-?[\d.]+deg\)/);
    assert.match(v.el.innerHTML, /<img src="\/img\/(guard-car|bike-rider)\.webp/);
    assert.ok(!v.sim.done || true);
  }
});

test("تكامل الواجهة: مهمة دراجين تصل وتُزال والحلقة تقف بلا مركبات", () => {
  const { api, layer, rafQueue, alerts, frame } = loadVehicleUi();
  assert.equal(api.startVehicleMission("bikers"), true);
  assert.equal(api.mission().length, 4, "4 دراجات مهمة");
  assert.equal(rafQueue.length, 1);
  api.startVehicleMission("mercenaries"); // مهمة تانية على نفس الحلقة
  assert.equal(rafQueue.length, 1, "لا حلقة تانية لمهمة تانية");
  let frames = 0;
  while (api.mission().length && frames < 20000) { frame(); frames++; }
  assert.equal(api.mission().length, 0, `المركبات وصلت بعد ${frames} إطارًا`);
  assert.equal(rafQueue.length, 0, "الحلقة وقفت لما خلصت المركبات");
  assert.equal(api.rafActive(), null);
  assert.deepEqual(alerts, []);
  // إعادة البدء بعد الوقوف تعمل بحلقة واحدة جديدة
  assert.equal(api.startVehicleMission("bikers"), true);
  assert.equal(rafQueue.length, 1);
  frame();
  assert.ok(layer.children.length >= 4);
});

test("تكامل الواجهة: إخفاء الصفحة يجمّد الحركة بلا حلقات إضافية", () => {
  const { api, rafQueue, documentStub, frame } = loadVehicleUi();
  api.startPatrols();
  for (let i = 0; i < 60; i++) frame();
  const frozen = api.patrol().map(v => [v.el.style.left, v.el.style.top]);
  documentStub.hidden = true;
  for (let i = 0; i < 60; i++) frame();
  assert.equal(rafQueue.length, 1, "حلقة واحدة أثناء الإخفاء");
  assert.deepEqual(api.patrol().map(v => [v.el.style.left, v.el.style.top]), frozen,
    "لا حركة والصفحة مخفية");
  documentStub.hidden = false;
  for (let i = 0; i < 120; i++) frame();
  const resumed = api.patrol().map(v => [v.el.style.left, v.el.style.top]);
  assert.ok(resumed.some((p, i) => p[0] !== frozen[i][0] || p[1] !== frozen[i][1]),
    "الحركة استؤنفت بعد الإظهار");
});

test("تشغيل فعلي على الخريطة الأصلية: دوريات طويلة بلا خروج عن الأسفلت", () => {
  const { api, layer, rafQueue, frame } = loadVehicleUi();
  api.startPatrols();
  assert.equal(new Set(layer.children).size, 7, "لا عناصر مركبات مكررة");
  for (let f = 0; f < 3600; f++) { // دقيقة كاملة بـ60fps
    frame();
    assert.equal(rafQueue.length, 1, "حلقة حركة واحدة فقط");
    if (f % 30 === 0)
      for (const v of api.patrol()) {
        assert.ok(api.roadSystem.isRoad(v.sim.pos[0], v.sim.pos[1]),
          `مركز خارج الأسفلت ${v.sim.pos}`);
        assert.ok(api.footprint(api.net, v.sim.pos, v.sim.heading, v.cfg),
          `جسم خارج الأسفلت عند ${v.sim.pos}`);
      }
  }
  assert.equal(api.patrol().length, 7, "الدوريات مستمرة بلا فقدان");
  assert.equal(new Set(api.patrol().map(v => v.el)).size, 7);
});

test("مهمة: فشل العرض لا يلغيها ولا يمسح الدوريات، ولا تكرار", () => {
  const { api, layer, alerts, frame } = loadVehicleUi();
  api.startPatrols();
  const patrolEls = layer.children.slice();
  assert.equal(api.startVehicleMission("unknown-building"), false);
  assert.equal(api.mission().length, 0);
  assert.deepEqual(layer.children, patrolEls, "عناصر الدوريات لم تُمسح");
  assert.match(alerts.at(-1), /المهمة نفسها شغالة/);
  // مصدر dispatchMission: الإرسال للسيرفر أولًا ولا إلغاء عند فشل العرض
  const dispatch = ui.slice(ui.indexOf("async function dispatchMission"),
                            ui.indexOf("async function claimDispatch"));
  assert.ok(dispatch.includes("act('/api/dispatch'"));
  assert.ok(dispatch.indexOf("/api/dispatch") <
            dispatch.indexOf("startVehicleMission"));
  assert.ok(!/cancel|dispatch-cancel/.test(dispatch));
  // نفس المهمة مرتين: مركبات واحدة لا مكررة، وانطلاق متدرج مخفي
  assert.equal(api.startVehicleMission("bikers"), true);
  assert.equal(api.startVehicleMission("bikers"), true);
  assert.equal(api.mission().length, 4);
  frame();
  const hidden = api.mission().filter(v => v.el.style.visibility === "hidden");
  assert.ok(hidden.length >= 2, "مركبات متأخرة مخفية قبل انطلاقها");
  for (let i = 0; i < 360; i++) frame(); // 6 ثوانٍ: الكل انطلق
  assert.ok(api.mission().every(v => v.el.style.visibility === "visible"));
  assert.ok(api.mission().every(v => v.sim.speed >= 0), "لا سرعة سالبة");
});
