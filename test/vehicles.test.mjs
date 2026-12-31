import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  VEHICLE_CONFIG, buildNetwork, nearestRoadPoint, footprintFits,
  findRoute, mapToScreen, screenToMap, VehicleSim,
} from "../src/vehicles-core.mjs";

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
      assert.ok(near && near.dist < 0.01,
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
  assert.ok(Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]) < 1.5,
    "Delta Time: نفس المسافة تقريبًا");
});

test("منع التصادم: مركبة تقف خلف أخرى", () => {
  const route = findRoute(net, [8.4, 15.6], [8.4, 87.4], car);
  const lead = new VehicleSim(route, car), follow = new VehicleSim(route, car);
  lead.pos = [8.4, 30]; lead.done = false; lead.speed = 0;
  follow.pos = [8.4, 27]; follow.speed = car.speed;
  // محاكاة قصيرة: التابع لا يتجاوز القائد
  for (let i = 0; i < 90; i++) follow.step(1 / 30, [lead, follow]);
  assert.ok(follow.pos[1] <= lead.pos[1] + 0.01 || follow.speed === 0);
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

test("الواجهة تستخدم نفس النواة ومركبات SVG حقيقية لا إيموجي", () => {
  assert.match(ui, /VEHICLES-CORE/);
  assert.match(ui, /vehicleSvg/);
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
