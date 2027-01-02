import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  VEHICLE_CONFIG, buildNetwork, nearestRoadPoint, footprintFits,
  findRoute, mapToScreen, screenToMap, VehicleSim, dist, toPx,
  footprintInsideRoad, vehicleDimsPx, MAP_W, MAP_H,
} from "../src/vehicles-core.mjs";
import { PEOPLE_GATES, findPeopleGateRoute, validatePeopleGate, validatePeopleRoute, nextPeopleTarget } from "../src/people-gates.js";
import { getHumanDimensions } from "../src/human-scale.js";

const data = JSON.parse(readFileSync(new URL("../src/road-network.json", import.meta.url), "utf8"));
const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
const net = buildNetwork(data);
const car = VEHICLE_CONFIG.car, bike = VEHICLE_CONFIG.bike;

test("استخراج الطرق: شبكة حقيقية من صورة الخريطة ومقاطع غير صالحة مستبعدة", () => {
  assert.deepEqual(data.map_size, [1152, 2048]);
  assert.ok(data.vertical_roads.length >= 5 && data.horizontal_roads.length >= 8);
  const valid = data.segments.filter(s => s.valid);
  const invalid = data.segments.filter(s => !s.valid);
  assert.ok(valid.length >= 60, `valid=${valid.length}`);
  assert.ok(invalid.length >= 1, "لازم مقاطع ضعيفة الثقة تتسجل غير صالحة");
  for (const s of valid) assert.ok(s.mean_score >= data.confidence_threshold);
  // الشبكة فيها الصالح بس
  assert.equal(net.edges.length, valid.length);
});

test("اتصال الشبكة: كل العقد في مكوّن واحد رئيسي", () => {
  const seen = new Set([0]), stack = [0];
  while (stack.length) {
    const u = stack.pop();
    for (const { to } of net.adj[u]) if (!seen.has(to)) { seen.add(to); stack.push(to); }
  }
  assert.ok(seen.size >= net.nodes.length - 2,
    `متصل ${seen.size} من ${net.nodes.length}`);
});

test("بصمة المركبة داخل عرض الطريق، والطريق الضيق مرفوض", () => {
  assert.ok(footprintFits(3.0, car));
  assert.ok(!footprintFits(1.07, car), "طريق الحافة الضيق لا يتسع لسيارة");
  assert.ok(!footprintFits(1.07, bike));
  assert.ok(footprintFits(2.13, bike));
});

test("A*: مسار من بوابة الدراجين لخارج السور على خطوط المنتصف فقط", () => {
  const route = findRoute(net, [56.4, 9.5], [94.8, 26.2], bike);
  assert.ok(route && route.length >= 3);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1].point, b = route[i].point;
    assert.ok(Math.abs(a[0] - b[0]) < 1e-9 || Math.abs(a[1] - b[1]) < 1e-9,
      "كل مقطع محوري على شارع");
    assert.ok(footprintFits(route[i].edge.width, bike));
  }
});

test("وجهة بلا طريق صالح: رفض بلا بديل عشوائي", () => {
  assert.equal(findRoute(net, [56.4, 9.5], [500, 500], bike), null);
  assert.equal(nearestRoadPoint(net, [500, 500]), null);
});

test("محاكاة حركة كاملة: المركز على المنتصف والبصمة داخل الأسفلت كل خطوة", () => {
  const cases = [
    { from: [56.4, 9.5], to: [8.4, 87.4], vehicle: bike },
    { from: [20, 55.8], to: [94.8, 62.0], vehicle: car },
    { from: [80, 9.6], to: [32.1, 87.4], vehicle: car },
  ];
  for (const { from, to, vehicle } of cases) {
    const route = findRoute(net, from, to, vehicle);
    assert.ok(route, `مسار ${from} -> ${to}`);
    const sim = new VehicleSim(route, vehicle);
    let steps = 0;
    while (!sim.done && steps < 20000) {
      sim.step(1 / 30);
      steps++;
      // المركز على خط منتصف مقطع صالح: أقرب نقطة طريق على بُعد ~صفر
      const near = nearestRoadPoint(net, sim.pos, 1);
      assert.ok(near && near.dist < 0.5, // انحراف بالبكسل
        `انحراف عن المنتصف ${near?.dist} عند ${sim.pos}`);
      assert.ok(footprintFits(sim.edge.width, vehicle),
        `بصمة خارج عرض الطريق ${sim.edge.width}`);
    }
    assert.ok(sim.done, "المركبة وصلت");
    assert.ok(Math.hypot(sim.pos[0] - route.at(-1).point[0],
                         sim.pos[1] - route.at(-1).point[1]) < 1e-9);
  }
});

test("تباطؤ عند الانعطاف وسرعة مستقلة عن عدد الإطارات", () => {
  const route = findRoute(net, [56.4, 9.5], [8.4, 87.4], bike);
  const a = new VehicleSim(route, bike), b = new VehicleSim(route, bike);
  for (let i = 0; i < 300; i++) a.step(1 / 30);       // 10 ثوانٍ بـ30fps
  for (let i = 0; i < 600; i++) b.step(1 / 60);       // 10 ثوانٍ بـ60fps
  assert.ok(dist(a.pos, b.pos) < 17,
    "Delta Time: نفس المسافة تقريبًا بالبكسل");
});

test("منع التصادم: مركبتان بتقدم حقيقي على نفس المسار بلا تداخل", () => {
  const route = findRoute(net, [20, 50.4], [94.8, 50.4], car);
  assert.ok(route);
  const lead = new VehicleSim(route, car), follow = new VehicleSim(route, bike); // دراجة أسرع تلحق بسيارة
  // القائد يتقدم فعليًا أولًا بمحاكاة حقيقية، ثم يبدأ التابع خلفه
  for (let i = 0; i < 150; i++) lead.step(1 / 30);
  assert.ok(lead.progressPx() > 100, `تقدم القائد ${lead.progressPx()}px`);
  assert.equal(follow.progressPx(), 0);
  const carLenPx = vehicleDimsPx(car).lengthPx;
  let minGapPx = Infinity, followSlowed = false, caughtUp = false;
  for (let i = 0; i < 3000 && !lead.done; i++) {
    lead.step(1 / 30, [lead, follow]);
    follow.step(1 / 30, [lead, follow]);
    const gapPx = dist(lead.pos, follow.pos);
    minGapPx = Math.min(minGapPx, gapPx);
    if (follow.speed < bike.speed * 0.85 && follow.progressPx() > 200) followSlowed = true;
    if (gapPx < carLenPx * 2.2) caughtUp = true;
    assert.ok(follow.progressPx() < lead.progressPx(),
      "التابع لا يتجاوز القائد أبدًا");
  }
  assert.ok(caughtUp, "التابع لحق بالقائد فعلًا (الاختبار مش شكلي)");
  assert.ok(followSlowed, "التابع بطّأ خلف القائد");
  const minAllowedPx = (carLenPx + vehicleDimsPx(bike).lengthPx) / 2;
  assert.ok(minGapPx >= minAllowedPx,
    `أصغر فجوة مراكز ${minGapPx.toFixed(1)}px >= نصفا الطولين ${minAllowedPx.toFixed(1)}px: لا تداخل`);
});

test("مسافات وسرعات بالبكسل الفعلي 1152×2048 لا بوحدات %", () => {
  assert.equal(MAP_W, 1152); assert.equal(MAP_H, 2048);
  assert.equal(dist([0, 0], [100, 0]), 1152);
  assert.equal(dist([0, 0], [0, 100]), 2048);
  assert.ok(Math.abs(dist([0, 0], [100, 100]) - Math.hypot(1152, 2048)) < 1e-9);
  assert.deepEqual(toPx([50, 50]), [576, 1024]);
  // أقرب شارع حقيقي لمركز الدراجين بالبكسل: الشرقي 116.4px،
  // بعد استبعاد خط x=47.4 الوهمي الذي كان يمر فوق المباني
  const near = nearestRoadPoint(net, [56.4, 9.5], 161, bike);
  assert.deepEqual(near.point, [66.5, 9.5]);
  assert.ok(Math.abs(near.dist - 116.35) < 0.01, `dist=${near.dist}px`);
  // A* بتكلفة بكسل: طول المسار = مجموع أطوال مقاطعه بالبكسل
  const route = findRoute(net, [56.4, 9.5], [8.4, 87.4], bike);
  const sim = new VehicleSim(route, bike);
  let sum = 0;
  for (let i = 1; i < route.length; i++) sum += dist(route[i - 1].point, route[i].point);
  assert.ok(Math.abs(sim.routeLengthPx - sum) < 1e-9);
  assert.ok(sim.routeLengthPx > 2200 && sim.routeLengthPx < 2350,
    `طول مسار الدراجين ${sim.routeLengthPx.toFixed(0)}px`);
  // سرعة الدراجة بالبكسل/ثانية: بعد 10 ثوانٍ تقدم ~450-510px
  const straight = findRoute(net, [8.4, 62.0], [94.8, 62.0], bike);
  const s2 = new VehicleSim(straight, bike);
  for (let i = 0; i < 300; i++) s2.step(1 / 30);
  assert.ok(s2.progressPx() > 420 && s2.progressPx() < 520,
    `تقدم 10 ثوانٍ ${s2.progressPx().toFixed(0)}px بسرعة قصوى ${bike.speed}px/s`);
  assert.ok(Math.abs(s2.pos[1] - 62.0) < 1e-9, "على خط المنتصف الأفقي");
});

test("بصمة كاملة أثناء الانعطاف: مستطيل موجّه داخل الأسفلت كل خطوة", () => {
  const cases = [
    { from: [8.4, 15.6], to: [66.5, 62.0], vehicle: car },
    { from: [94.8, 26.2], to: [32.1, 15.6], vehicle: car },
    { from: [66.5, 62.0], to: [8.4, 15.6], vehicle: car },
    { from: [32.1, 15.6], to: [94.8, 26.2], vehicle: car },
    { from: [56.4, 9.5], to: [8.4, 87.4], vehicle: bike },
  ];
  for (const { from, to, vehicle } of cases) {
    const route = findRoute(net, from, to, vehicle);
    assert.ok(route, `مسار ${from} -> ${to}`);
    for (const dt of [1 / 20, 1 / 30, 1 / 60]) {
      const sim = new VehicleSim(route, vehicle);
      let guard = 0;
      while (!sim.done && guard++ < 30000) {
        sim.step(dt);
        assert.ok(footprintInsideRoad(net, sim.pos, sim.heading, vehicle),
          `بصمة خارج الأسفلت عند ${sim.pos} اتجاه ${sim.heading} dt=${dt}`);
      }
      assert.ok(sim.done);
    }
  }
  // سلبي: بصمة فوق قصر، وقطر سيارة عند تقاطع T ضيق، مرفوضة
  assert.equal(footprintInsideRoad(net, [49.5, 31.0], 0, car), false);
  assert.equal(footprintInsideRoad(net, [32.1, 26.2], Math.PI / 4,
    { ...car, length: 3.4, width: 1.8 }), false);
  assert.ok(footprintInsideRoad(net, [32.1, 50.4], 0, car));
});

test("تحويل الإحداثيات مع الزوم والتحريك قابل للعكس", () => {
  const view = { tx: -120, ty: -300, w: 390, h: 844, scale: 2.4 };
  for (const p of [[8.4, 15.6], [56.4, 50.4], [94.8, 87.4]]) {
    const back = screenToMap(mapToScreen(p, view), view);
    assert.ok(Math.abs(back[0] - p[0]) < 1e-9 && Math.abs(back[1] - p[1]) < 1e-9);
  }
});

test("أحجام واقعية صغيرة وعدد محدود قابل للتحكم", () => {
  assert.ok(VEHICLE_CONFIG.guardCars <= 4 && VEHICLE_CONFIG.bikes <= 6);
  assert.ok(bike.width < car.width && bike.length < car.length);
  assert.ok(car.width <= 1.6, "سيارة صغيرة على مقاس الشارع ~3%");
});

test("الواجهة تستخدم نفس النواة وصور مركبات حقيقية لا إيموجي", () => {
  assert.match(ui, /VEHICLES-CORE/);
  assert.match(ui, /vehicleSprite/);
  assert.match(ui, /guard-car\.webp/);
  assert.match(ui, /bike-rider\.webp/);
  assert.ok(!ui.includes("['🏍️','🏍️'"), "لا مركبات إيموجي");
  assert.match(ui, /requestAnimationFrame/);
});

import { createRoadSystem } from "../src/vehicles-core.mjs";
const roads = createRoadSystem(net);

test("RoadSystem.isRoad: الأسفلت طريق والمباني والخضرة لا", () => {
  assert.ok(roads.isRoad(32.1, 50.4), "تقاطع أسفلت");
  assert.ok(roads.isRoad(8.4, 62.0));
  assert.ok(!roads.isRoad(49.5, 31.0), "قلب قصر الزعيم مش طريق");
  assert.ok(!roads.isRoad(20, 31.4), "قلب السوق مش طريق");
  assert.ok(!roads.isRoad(56.5, 20.2), "قلب المستشفى مش طريق");
  assert.ok(!roads.isRoad(-5, 50) && !roads.isRoad(NaN, 50));
});

test("RoadSystem.validatePath: يقبل مسار المنتصف ويرفض العبور فوق المباني", () => {
  const good = roads.getRoadPath([56.4, 9.5], [8.4, 87.4], bike);
  assert.ok(good && roads.validatePath(good, bike));
  assert.ok(!roads.validatePath([[56.4, 9.5], [49.5, 31.0], [8.4, 87.4]], bike),
    "خط مستقيم فوق القصر مرفوض");
  assert.ok(!roads.validatePath([[32.1, 50.4]], bike));
  assert.ok(!roads.validatePath(null, bike));
});

test("RoadSystem.getRoadPath: مسار صالح أو null بلا عشوائية", () => {
  const p = roads.getRoadPath([20, 55.8], [94.8, 62.0], car);
  assert.ok(p && roads.validatePath(p, car));
  assert.equal(roads.getRoadPath([20, 55.8], [500, 500], car), null);
});

import { rgbToHsv, asphaltScore, binaryRoadMask } from "../src/road-detector.js";
import { skeletonize, centerlinePoints } from "../src/road-centerline.js";

test("road-detector: RGB/HSV ودرجة أسفلت تميز الأسفلت من الذهبي والأخضر", () => {
  assert.ok(asphaltScore(70, 72, 80) > 0.5, "أسفلت رمادي مزرق");
  assert.equal(asphaltScore(220, 170, 60), 0, "ذهبي مباني");
  assert.equal(asphaltScore(40, 140, 50), 0, "خضرة مشبعة");
  const [h, s, v] = rgbToHsv(255, 0, 0);
  assert.ok(Math.abs(h) < 1 && s === 1 && v === 1);
});

test("road-detector: Binary Mask من بيانات Canvas خام", () => {
  const w = 10, h = 10, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const road = i % w >= 4 && i % w <= 6; // شريط أسفلت رأسي
    const [r, g, b] = road ? [70, 72, 80] : [220, 170, 60];
    data.set([r, g, b, 255], i * 4);
  }
  const m = binaryRoadMask({ data, width: w, height: h });
  assert.equal(m.roadPixels, 30);
  assert.ok(Math.abs(m.coverage - 0.3) < 1e-9);
});

test("road-centerline: Skeletonization يرقق الطريق لخط منتصف واحد", () => {
  const w = 60, h = 60, mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 26; x <= 34; x++) mask[y * w + x] = 1;
  for (let x = 0; x < w; x++) for (let y = 26; y <= 34; y++) mask[y * w + x] = 1;
  const skel = skeletonize(mask, w, h);
  const pts = centerlinePoints(skel);
  assert.ok(skel.pixels < mask.reduce((a, b) => a + b, 0) / 3, "ترقيق فعلي");
  // خط المنتصف الرأسي عند x≈50% والأفقي عند y≈50%
  assert.ok(pts.some(([x, y]) => Math.abs(x - 50) < 3 && y < 20));
  assert.ok(pts.some(([x, y]) => Math.abs(y - 50) < 3 && x < 20));
  // لا نقاط بعيدة عن محوري الطريقين
  for (const [x, y] of pts)
    assert.ok(Math.abs(x - 50) < 4 || Math.abs(y - 50) < 4, `نقطة هيكل شاردة ${x},${y}`);
});

test("انعطاف: الدوران يطابق اتجاه المقطع والبصمة داخل الأسفلت", () => {
  const route = findRoute(net, [8.4, 15.6], [66.5, 62.0], car);
  assert.ok(route && route.length >= 3, "مسار فيه انعطافات");
  const sim = new VehicleSim(route, car);
  let turns = 0, prevSeg = 0, guard = 0;
  while (!sim.done && guard++ < 30000) {
    sim.step(1 / 30);
    if (sim.seg !== prevSeg) { turns++; prevSeg = sim.seg; }
    if (!sim.done) {
      const a = toPx(route[sim.seg].point), b = toPx(route[sim.seg + 1].point);
      const want = Math.atan2(b[1] - a[1], b[0] - a[0]);
      assert.ok(Math.abs(sim.heading - want) < 1e-12,
        `دوران ${sim.heading} لا يطابق المسار ${want}`);
      assert.ok(footprintInsideRoad(net, sim.pos, sim.heading, car),
        `جزء من الجسم خارج الأسفلت عند ${sim.pos}`);
    }
  }
  assert.ok(sim.done && turns >= 1);
});

test("نقاط الدوريات: كل زوج متصل بمسار صالح للسيارة والدراجة", () => {
  const pts = [[8.4, 15.6], [94.8, 26.2], [32.1, 87.4],
               [66.5, 62.0], [32.1, 15.6], [8.4, 73.8]];
  for (const vehicle of [car, bike])
    for (let i = 0; i < pts.length; i++)
      for (let j = 0; j < pts.length; j++) {
        if (i === j) continue;
        assert.ok(roads.getRoadPath(pts[i], pts[j], vehicle),
          `دورية ${i}->${j} بلا مسار صالح`);
      }
});

test("تأخير الانطلاق: واقفة تمامًا ثم تنطلق بلا سرعة سالبة", () => {
  const route = findRoute(net, [8.4, 62.0], [94.8, 62.0], bike);
  const sim = new VehicleSim(route, bike, 2);
  const start = sim.pos.slice();
  for (let i = 0; i < 57; i++) sim.step(1 / 30); // 1.9 ثانية
  assert.deepEqual(sim.pos, start);
  assert.equal(sim.speed, 0);
  for (let i = 0; i < 90; i++) sim.step(1 / 30);
  assert.ok(sim.progressPx() > 0 && sim.speed > 0, "انطلقت بعد التأخير");
});

test("تصادم مع تأخير انطلاق: قافلة واحدة بلا تداخل وكلها تصل", () => {
  const route = findRoute(net, [20, 50.4], [94.8, 50.4], bike);
  assert.ok(route);
  const convoy = [0, 1.6, 3.2, 4.8].map(d => new VehicleSim(route, bike, d));
  const minGap = vehicleDimsPx(bike).lengthPx;
  let guard = 0;
  while (!convoy.every(s => s.done) && guard++ < 20000) {
    for (const s of convoy) s.step(1 / 30, convoy);
    const launched = convoy.filter(s => s.delay === 0 && !s.done);
    for (let i = 0; i < launched.length; i++)
      for (let j = i + 1; j < launched.length; j++)
        assert.ok(dist(launched[i].pos, launched[j].pos) >= minGap - 1e-9,
          "مركبتا قافلة متداخلتان");
  }
  assert.ok(convoy.every(s => s.done));
});

// ── تصادم متقاطع (مراجعة ChatGPT على PR #2) ──
// تداخل مستطيلين موجّهين بفحص SAT مستقل عن كود المحاكاة.
function bodiesOverlap(a, b) {
  const corners = (s) => {
    const c = toPx(s.pos), d = vehicleDimsPx(s.vehicle);
    const hl = d.lengthPx / 2, hw = d.widthPx / 2;
    const u = [Math.cos(s.heading), Math.sin(s.heading)], v = [-u[1], u[0]];
    return [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]].map(([x, y]) =>
      [c[0] + x * u[0] + y * v[0], c[1] + x * u[1] + y * v[1]]);
  };
  const A = corners(a), B = corners(b), axes = [];
  for (const s of [a, b]) {
    axes.push([Math.cos(s.heading), Math.sin(s.heading)]);
    axes.push([-Math.sin(s.heading), Math.cos(s.heading)]);
  }
  for (const ax of axes) {
    const pa = A.map(p => p[0] * ax[0] + p[1] * ax[1]);
    const pb = B.map(p => p[0] * ax[0] + p[1] * ax[1]);
    if (Math.max(...pa) < Math.min(...pb) ||
        Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}

// محاكاة جماعية: لا تداخل أجسام أبدًا، البصمة داخل الأسفلت، والكل يصل.
function runCrossing(sims, dt = 1 / 30) {
  let steps = 0, yielded = false;
  while (!sims.every(s => s.done) && steps < 20000) {
    for (const s of sims) s.step(dt, sims);
    steps++;
    for (let i = 0; i < sims.length; i++)
      for (let j = i + 1; j < sims.length; j++) {
        // المنتهية تزيلها الواجهة من قائمة المركبات فور وصولها
        if (sims[i].delay > 0 || sims[j].delay > 0 ||
            sims[i].done || sims[j].done) continue;
        assert.ok(!bodiesOverlap(sims[i], sims[j]),
          `تداخل أجسام عند ${sims[i].pos} و${sims[j].pos}`);
      }
    if (steps % 5 === 0)
      for (const s of sims)
        if (s.delay === 0 && !s.done)
          assert.ok(footprintInsideRoad(net, s.pos, s.heading, s.vehicle),
            `بصمة خارج الأسفلت عند ${s.pos}`);
    if (steps > 90 && sims.some(s => !s.done && s.delay === 0 && s.speed < 5))
      yielded = true;
  }
  assert.ok(sims.every(s => s.done), "كل المركبات وصلت بلا جمود");
  return yielded;
}

test("تصادم متقابل: سيارتان وسيارة/دراجة تتجاوزان بانحراف يمين داخل الأسفلت", () => {
  runCrossing([
    new VehicleSim(findRoute(net, [8.4, 62.0], [94.8, 62.0], car), car),
    new VehicleSim(findRoute(net, [94.8, 62.0], [8.4, 62.0], car), car),
  ]);
  runCrossing([
    new VehicleSim(findRoute(net, [8.4, 50.4], [94.8, 50.4], car), car),
    new VehicleSim(findRoute(net, [94.8, 50.4], [8.4, 50.4], bike), bike, 1),
  ]);
  // شارع رأسي ضيق نسبيًا (عرض 3%) سيارة قصاد سيارة
  runCrossing([
    new VehicleSim(findRoute(net, [32.1, 38.3], [32.1, 62.0], car), car),
    new VehicleSim(findRoute(net, [32.1, 62.0], [32.1, 38.3], car), car),
  ]);
});

test("تصادم تقاطع: وصول متزامن لمركز التقاطع وأحدهما ينتظر", () => {
  const yielded = runCrossing([
    new VehicleSim(findRoute(net, [32.1, 50.4], [94.8, 50.4], car), car),
    new VehicleSim(findRoute(net, [66.5, 62.0], [66.5, 38.3], car), car, 4),
  ]);
  assert.ok(yielded, "مركبة انتظرت قبل منطقة التعارض فعلًا");
  // أربع مركبات من الجهات الأربع في وقت واحد
  runCrossing([
    new VehicleSim(findRoute(net, [8.4, 50.4], [94.8, 50.4], car), car),
    new VehicleSim(findRoute(net, [94.8, 50.4], [8.4, 50.4], bike), bike),
    new VehicleSim(findRoute(net, [66.5, 62.0], [66.5, 38.3], bike), bike),
    new VehicleSim(findRoute(net, [66.5, 38.3], [66.5, 62.0], car), car),
  ]);
});

test("تصادم انعطاف: سيارة تنعطف أمام دراجة قادمة مستقيمًا", () => {
  const turnRoute = [
    { point: [8.4, 50.4], edge: { width: 3.38 } },
    { point: [32.1, 50.4], edge: { width: 3 } },
    { point: [32.1, 87.4], edge: { width: 3 } },
  ];
  for (const delay of [0, 0.5, 1, 1.5, 2])
    runCrossing([
      new VehicleSim(turnRoute, car),
      new VehicleSim(findRoute(net, [66.5, 50.4], [8.4, 50.4], bike),
                     bike, delay),
    ]);
});

test("مقطع ضيق لا يتسع للتجاوز: لا دخول على مقابلة بداخله", () => {
  // y=38.3 عرضه 2.13%: سيارتان لا تتجاوزان، فتنتظر الثانية عند مدخله
  const a = [
    { point: [32.1, 26.2], edge: { width: 3 } },
    { point: [32.1, 38.3], edge: { width: 3 } },
    { point: [66.5, 38.3], edge: { width: 2.13 } },
    { point: [66.5, 50.4], edge: { width: 3 } },
  ];
  const b = [
    { point: [66.5, 50.4], edge: { width: 3 } },
    { point: [66.5, 38.3], edge: { width: 3 } },
    { point: [32.1, 38.3], edge: { width: 2.13 } },
    { point: [32.1, 26.2], edge: { width: 3 } },
  ];
  for (const delay of [0, 1, 3])
    runCrossing([new VehicleSim(a, car), new VehicleSim(b, car, delay)]);
});

test("انطلاق من نفس النقطة: لا ظهور فوق مركبة انطلقت قبلي", () => {
  const route = findRoute(net, [94.8, 26.2], [32.1, 15.6], car);
  assert.ok(route);
  runCrossing([
    new VehicleSim(route, car, 1.6),
    new VehicleSim(route, bike, 0.8),
  ]);
});

test("إصلاح لقطات محمد: لا مركبات فوق المباني وأشخاص صغار وشريط لا يُقص", () => {
  // خط x=47.4 الوهمي مستبعد كله من الشبكة الصالحة
  const valid = data.segments.filter(s => s.valid);
  assert.equal(valid.filter(s => s.a[0] === 47.4 && s.b[0] === 47.4).length, 0,
    "لا مقطع رأسي صالح على x=47.4 فوق القصر والبنك والورشة");
  assert.ok(data.segments.some(s => s.false_vertical_road),
    "الاستبعاد موثق في بيانات الاستخراج");
  // لا مسار دورية يعبر رأسيًا عند x=47.4
  const pts = [[8.4, 15.6], [94.8, 26.2], [32.1, 87.4],
               [66.5, 62.0], [32.1, 15.6], [8.4, 73.8]];
  for (const a of pts) for (const b of pts) {
    if (a === b) continue;
    const route = findRoute(net, a, b, car);
    assert.ok(route, `مسار ${a} -> ${b}`);
    for (let i = 1; i < route.length; i++) {
      const p = route[i - 1].point, q = route[i].point;
      assert.ok(!(p[0] === 47.4 && q[0] === 47.4 && p[1] !== q[1]),
        "مسار رأسي فوق المباني عند x=47.4");
    }
  }
  // الأشخاص: 9×18px عند مرجع 1152، بتناسب زوم كامل بلا حد أدنى أو أقصى
  assert.match(ui, /function getHumanDimensions\(displayedMapWidth, variant\)/);
  assert.match(ui, /getHumanDimensions\(displayedMapWidth,w\.def\.heightVariant\)/);
  assert.doesNotMatch(ui, /personH=Math\.min\(/);
  assert.ok(!ui.includes("mapScale*0.021"), "الحجم العملاق القديم اتشال");
  assert.match(ui, /#people3d\{position:absolute;inset:0;width:100%;height:100%/,
    "كانفس الأشخاص بمقاس الشاشة لا بحجم buffer مضروبًا في كثافة البكسل");
  // شبكة بوابات الأشخاص بدل عقد المشي العشوائية القديمة
  assert.ok(!ui.includes("WALK_NODES") && !ui.includes("WALK_EDGES"));
  assert.equal(PEOPLE_GATES.length, 24);
  for (const gate of PEOPLE_GATES) assert.ok(validatePeopleGate(net, gate), gate.id);
  let directed = 0;
  for (const from of PEOPLE_GATES) for (const to of PEOPLE_GATES) {
    if (from === to) continue;
    const route = findPeopleGateRoute(net, from.id, to.id);
    assert.ok(route && validatePeopleRoute(net, route), from.id + " -> " + to.id);
    directed++;
  }
  assert.equal(directed, 552);
  assert.equal(nextPeopleTarget(
    { category: "family", currentGate: "family_home", scheduleIndex: 0 }, { level: 1 }).gateId,
    "palace", "وجهة ثابتة لا عشوائية");
  assert.deepEqual(
    [getHumanDimensions(1152).width, getHumanDimensions(1152).height], [9, 18]);
  assert.deepEqual(
    [getHumanDimensions(576).width, getHumanDimensions(576).height], [4.5, 9]);
  assert.deepEqual(
    [getHumanDimensions(2304).width, getHumanDimensions(2304).height], [18, 36]);
  // مركبات مقروءة: أكبر من v3.35 وبصور حقيقية
  assert.ok(car.length >= 2.5 && car.width >= 1.3, "سيارة مقروءة على الموبايل");
  assert.ok(bike.length >= 1.9 && bike.width >= 0.86, "دراجة مقروءة على الموبايل");
  assert.match(ui, /guard-car\.webp/);
  assert.match(ui, /bike-rider\.webp/);
  // شريط علوي مدمج وأزرار أصغر وزوم أفقي
  assert.match(ui, /#logoBox>div\{display:none\}/);
  assert.match(ui, /function compactNum/);
  assert.match(ui, /\.side-btn\{width:44px/);
  assert.match(ui, /#zoomBtns\{bottom:calc\(env\(safe-area-inset-bottom\) \+ 8px\);left:8px;display:flex/);
});
