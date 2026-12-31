import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HUMAN_SCALE,
  getHumanDimensions,
  getHumanScreenDimensions,
  humanWorldToScreen,
  clampHumanVariant,
  HUMAN_HEIGHT_RATIO,
} from "../src/human-scale.js";

const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
const wk = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");

test("مقياس مرجعي: 1152 -> شخص 24x12 (2.083% x 1.042%)", () => {
  const d = getHumanDimensions(1152);
  assert.equal(d.height, 24);
  assert.equal(d.width, 12);
  assert.ok(Math.abs(HUMAN_HEIGHT_RATIO - 0.02083) < 0.00001);
  assert.deepEqual(
    [getHumanDimensions(900).height, getHumanDimensions(900).width],
    [18.75, 9.375]);
  assert.deepEqual(
    [getHumanDimensions(1440).height, getHumanDimensions(1440).width],
    [30, 15]);
});

test("اختلاف محدود فقط 85%-115% على الأساس", () => {
  assert.ok(Math.abs(getHumanDimensions(1152, 0.9).height - 21.6) < 1e-9);
  assert.ok(Math.abs(getHumanDimensions(1152, 1.1).height - 26.4) < 1e-9);
  assert.equal(clampHumanVariant(0.5), 0.85);
  assert.equal(clampHumanVariant(2), 1.15);
  assert.equal(clampHumanVariant(undefined), 1);
});

test("كاش الأبعاد عند ثبات العرض", () => {
  assert.equal(getHumanDimensions(1152), getHumanDimensions(1152));
  assert.notEqual(getHumanDimensions(1152), getHumanDimensions(900));
});

test("الزوم يكبر ويصغر الشخص بنفس نسبة الخريطة بلا سقف بكسل", () => {
  const worldW = 475; // عالم خريطة هاتف نموذجي قبل الزوم
  const min = getHumanScreenDimensions(worldW, 0.82);
  const def = getHumanScreenDimensions(worldW, 1.5);
  const max = getHumanScreenDimensions(worldW, 4.5);
  assert.ok(Math.abs(def.height / min.height - 1.5 / 0.82) < 1e-9);
  assert.ok(Math.abs(max.height / min.height - 4.5 / 0.82) < 1e-9);
  assert.ok(max.height > 28, "لا سقف 28px يكسر التناسب عند أعلى زوم");
});

test("السحب يزيح الموضع فقط ولا يغير الأبعاد", () => {
  const view = { tx: -100, ty: -200, worldW: 475, worldH: 844, zoom: 2 };
  const a = humanWorldToScreen([31.8, 25], view);
  const b = humanWorldToScreen([31.8, 25], { ...view, tx: 50, ty: 80 });
  assert.equal(b[0] - a[0], 150);
  assert.equal(b[1] - a[1], 280);
  assert.equal(
    getHumanScreenDimensions(view.worldW, view.zoom).height,
    getHumanScreenDimensions(view.worldW, view.zoom).height);
});

test("تناسب مع المركبات: أصغر من طول السيارة والدراجة وأضيق من عرضهما", () => {
  const person = getHumanDimensions(1152); // 24x12
  const car = { length: 1152 * 0.025, width: 1152 * 0.013 }; // 28.8x15
  const bike = { length: 1152 * 0.019, width: 1152 * 0.0086 }; // 21.9x9.9
  assert.ok(person.height < car.length, "الشخص أصغر بوضوح من طول السيارة");
  assert.ok(person.width < car.width);
  assert.ok(person.height / car.length < 0.85);
  assert.ok(person.width > bike.width, "عرض الشخص منطقي بجوار الدراجة");
  // قطعة مبنى نموذجية ~10% من ارتفاع الخريطة 2048 = 205px
  assert.ok(person.height < 2048 * 0.1 * 0.15, "لا يغطي واجهة مبنى");
});

test("الواجهة تستخدم الدالة المركزية وحدها بلا مقياس قديم", () => {
  for (const page of [ui, wk]) {
    assert.match(page, /function getHumanDimensions\(displayedMapWidth, variant\)/);
    assert.match(page, /getHumanDimensions\(displayedMapWidth,w\.def\.heightVariant\)/);
    assert.doesNotMatch(page, /personH=Math\.min\(/);
    assert.doesNotMatch(page, /mapScale\*0\.0085/);
    assert.match(page, /heightVariant:0\.9/);
    assert.match(page, /heightVariant:1\.1/);
    assert.match(page, /Bottom Center/);
    assert.match(page, /Depth Sorting/);
  }
});

test("مسارات المشي لا تعبر مباني وكل العقد داخل حدود الخريطة", () => {
  const grab = (name) => {
    const m = ui.match(new RegExp("var " + name + "=(\\{[\\s\\S]*?\\n\\}|\\[[\\s\\S]*?\\n\\]);"));
    assert.ok(m, name);
    return Function("return " + m[1])();
  };
  const nodes = grab("WALK_NODES");
  const edges = grab("WALK_EDGES");
  const obstacles = grab("WALK_OBSTACLES");
  for (const [x, y] of Object.values(nodes)) {
    assert.ok(x >= 3 && x <= 97 && y >= 3 && y <= 98, "عقدة داخل الحدود");
  }
  for (const [a, b] of edges) {
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = nodes[a][0] + (nodes[b][0] - nodes[a][0]) * t;
      const y = nodes[a][1] + (nodes[b][1] - nodes[a][1]) * t;
      for (const o of obstacles) {
        assert.ok(!(x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h),
          `مسار ${a}-${b} لا يعبر مبنى عند ${x},${y}`);
      }
    }
  }
});


test("HUMAN_SCALE المجمد والمستويات الأربعة الإلزامية", () => {
  assert.deepEqual({ ...HUMAN_SCALE }, {
    referenceMapWidth: 1152,
    referenceHeight: 24,
    referenceWidth: 12,
    heightRatio: 24 / 1152,
    widthRatio: 12 / 1152,
  });
  assert.ok(Object.isFrozen(HUMAN_SCALE));
  for (const [mapWidth, width, height] of [
    [576, 6, 12],
    [1152, 12, 24],
    [1728, 18, 36],
    [2304, 24, 48],
  ]) {
    const d = getHumanDimensions(mapWidth);
    assert.equal(d.width, width);
    assert.equal(d.height, height);
  }
  // تضاعف الزوم يضاعف الحجم بنفس النسبة تمامًا، بلا سقف أو حد أدنى.
  assert.equal(getHumanDimensions(2304).height, getHumanDimensions(1152).height * 2);
  assert.equal(getHumanDimensions(576).width, getHumanDimensions(1152).width / 2);
});

test("شاشات 360x640 و390x844 و430x932: الحجم من عرض الخريطة المعروض", () => {
  // mapWorldW في الواجهة = max(screenW, screenH*1152/2048)،
  // والزوم الأدنى يجعل عرض الخريطة المعروض مساويًا لعرض الشاشة تقريبًا.
  for (const [screenW, screenH] of [[360, 640], [390, 844], [430, 932]]) {
    const worldW = Math.max(screenW, screenH * 1152 / 2048);
    const minScale = screenW / worldW;
    const atMin = getHumanScreenDimensions(worldW, minScale);
    const atDouble = getHumanScreenDimensions(worldW, minScale * 2);
    assert.ok(Math.abs(atMin.height - screenW * 24 / 1152) < 1e-9);
    assert.ok(Math.abs(atDouble.height - atMin.height * 2) < 1e-9);
    assert.ok(Math.abs(atDouble.width - atMin.width * 2) < 1e-9);
  }
});

test("سحب أربع اتجاهات وزوايا: الموضع يتحرك والحجم ثابت", () => {
  const view = { tx: 0, ty: 0, worldW: 1152, worldH: 2048, zoom: 1.5 };
  const center = humanWorldToScreen([50, 50], view);
  for (const [dx, dy] of [[40, 0], [-40, 0], [0, 40], [0, -40]]) {
    const moved = humanWorldToScreen([50, 50], { ...view, tx: dx, ty: dy });
    assert.equal(moved[0] - center[0], dx);
    assert.equal(moved[1] - center[1], dy);
  }
  for (const corner of [[0, 0], [100, 0], [0, 100], [100, 100]]) {
    const [x, y] = humanWorldToScreen(corner, view);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
  }
  assert.equal(getHumanDimensions(1728).height, 36);
});

test("الواجهة: Bounding Box وارتكاز قدمين ونماذج ثلاثة وfallback", () => {
  for (const page of [ui, wk]) {
    assert.match(page, /const HUMAN_SCALE = Object\.freeze\(\{/);
    assert.match(page, /var displayedMapWidth=mapWorldW\*mapScale;/);
    assert.match(page, /var humanDimensions=getHumanDimensions\(displayedMapWidth\);/);
    assert.match(page, /new THREE\.Box3\(\)\.setFromObject\(gltf\.scene\)/);
    assert.match(page, /obj\.position\.set\(-asset\.center\.x,-asset\.box\.min\.y,-asset\.center\.z\)/);
    assert.match(page, /w\.group\.scale\.setScalar\(dims\.height\/w\.modelH\)/);
    assert.match(page, /\/models\/mafia-boss\.glb/);
    assert.match(page, /\/models\/guard-overcoat\.glb/);
    assert.match(page, /\/models\/navy-suit\.glb/);
    assert.match(page, /\/models\/citizen-male\.glb/);
    assert.match(page, /realisticHumanAssetsReady/);
    assert.match(page, /function vehicleNearPerson\(w\)/);
    assert.match(page, /vehiclePause/);
    assert.match(page, /if\(document\.hidden\)return;/);
    assert.match(page, /if\(w\.group\.visible&&w\.mixerDt\)/);
    assert.doesNotMatch(page, /Math\.min\(HUMAN_MAX_VARIANT/);
  }
  assert.match(wk, /"\/models\/mafia-boss\.glb": "model:mafia-boss"/);
  assert.match(wk, /"\/models\/guard-overcoat\.glb": "model:guard-overcoat"/);
  assert.match(wk, /"\/models\/navy-suit\.glb": "model:navy-suit"/);
});
