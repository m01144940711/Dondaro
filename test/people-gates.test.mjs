import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildNetwork } from "../src/road-centerline.js";
import {
  PEOPLE_GATES, PEOPLE_GATE_BY_ID, PeopleGateSim,
  PEOPLE_FOOTPRINT, PEOPLE_BODY_WIDTH_PX, PEOPLE_BODY_LENGTH_PX,
  PEOPLE_BODY_SAFETY_GAP_PX, PEOPLE_MAX_ACTIVE, PEOPLE_MAX_TOTAL,
  PEOPLE_QUEUE_MAX_SKIPS, PeopleCollisionValidator,
  findPeopleGateRoute, validatePeopleGate, validatePeopleRoute,
  nextPeopleTarget, peopleGateEnabled, peopleBodyCorners,
  peopleBodyInsideRoad, peopleBodiesOverlap,
} from "../src/people-gates.js";

const data = JSON.parse(readFileSync(new URL("../src/road-network.json", import.meta.url), "utf8"));
const net = buildNetwork(data);
const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
const peopleSource = readFileSync(new URL("../src/people-gates.js", import.meta.url), "utf8");

function assertBodiesSafe(sim) {
  assert.ok(sim.activeCount() <= PEOPLE_MAX_ACTIVE,
    "لا يتجاوز النشطون " + PEOPLE_MAX_ACTIVE);
  for (const agent of sim.agents.filter(agent => agent.active))
    assert.ok(peopleBodyInsideRoad(net, agent.pos, agent.heading),
      agent.id + " كامل جسمه خارج الأسفلت " + agent.pos);
  const active = sim.agents.filter(agent => agent.active);
  for (let i = 0; i < active.length; i++)
    for (let j = i + 1; j < active.length; j++)
      assert.equal(peopleBodiesOverlap(
        active[i].pos, active[i].heading,
        active[j].pos, active[j].heading), false,
        "تداخل أجسام " + active[i].id + " و" + active[j].id);
}

test("24 بوابة مرتبطة بالمباني الصحيحة وبمواضع محمد المعدلة", () => {
  assert.equal(PEOPLE_GATES.length, 24);
  assert.equal(new Set(PEOPLE_GATES.map(g => g.id)).size, 24);
  assert.equal(PEOPLE_GATE_BY_ID.family_home.buildingId, "training");
  assert.equal(PEOPLE_GATE_BY_ID.training_center.buildingId, "training_center");
  assert.deepEqual(PEOPLE_GATE_BY_ID.mercenaries.point, [77, 15.6]);
  assert.deepEqual(PEOPLE_GATE_BY_ID.hospital.point, [56.5, 26.2]);
  assert.deepEqual(PEOPLE_GATE_BY_ID.palace.point, [55, 38.3]);
  assert.deepEqual(PEOPLE_GATE_BY_ID.bank.point, [52.5, 50.4]);
  assert.deepEqual(PEOPLE_GATE_BY_ID.workshop.point, [52.5, 62]);
  assert.deepEqual(PEOPLE_GATE_BY_ID.fuel.point, [83, 62]);
  for (const gate of PEOPLE_GATES) assert.ok(validatePeopleGate(net, gate), gate.id);
  assert.equal(validatePeopleGate(net, { x: 50, y: 10 }), false);
  assert.deepEqual(
    PEOPLE_GATES.filter(g => g.entranceAlignment === "APPROVED_BY_MOHAMED").map(g => g.id),
    ["hospital"], "اعتماد محمد الصريح للمستشفى فقط");
  assert.equal(PEOPLE_GATES.filter(g =>
    g.entranceAlignment === "VISUALLY_CHECKED_ON_ASPHALT_ENTRANCE_UNAPPROVED").length, 23,
    "باقي البوابات مراجعة بصرية على الأسفلت، لا اعتماد مدخل من محمد");
});

test("بصمة الشخص 9×18 فعلًا عند مرجع خريطة 1152px", () => {
  assert.equal(PEOPLE_BODY_WIDTH_PX, 9);
  assert.equal(PEOPLE_BODY_LENGTH_PX, 18);
  assert.equal(PEOPLE_FOOTPRINT.width * 1152 / 100, 9);
  assert.equal(PEOPLE_FOOTPRINT.length * 1152 / 100, 18);
  const corners = peopleBodyCorners([50, 50], 0)
    .map(([x, y]) => [x / 100 * 1152, y / 100 * 2048]);
  const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 18) < 1e-9,
    "الطول على اتجاه المشي 18px");
  assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - 9) < 1e-9,
    "العرض عمودي على اتجاه المشي 9px");
});

test("منع التصادم بأبعاد الجسم واتجاهه لا بمسافة مركزية واحدة", () => {
  const at = (xPx, yPx) => [xPx / 1152 * 100, yPx / 2048 * 100];
  // القديم كان يسمح بمركزين على بعد 14px؛ جسمان طولهما 18 في
  // الاتجاه نفسه يتداخلان فعليًا عند هذه المسافة.
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(114, 100), 0, 0), true);
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(118, 100), 0, 0), false);
  // المعاملان 0 هنا اتجاها الجسمين، وفجوة الأمان الافتراضية 1px
  // تمرر صراحة حتى لا تُقرأ كفجوة صفر.
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(118.5, 100), 0,
    PEOPLE_BODY_SAFETY_GAP_PX), true, "فجوة الأمان 1px");
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(119, 100), 0), false);
  // جنبًا إلى جنب يكفي عرض الجسم 9px + فجوة الأمان.
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(100, 109), 0, 0), false);
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(100, 110), 0), false);
  // اتجاهان متعامدان: الطول على محور والعرض على الآخر.
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(113, 100), Math.PI / 2, 0), true);
  assert.equal(peopleBodiesOverlap(at(100, 100), 0, at(114, 100), Math.PI / 2, 0), false);
});

test("552 مسارًا موجهًا بوابة لبوابة وكامل الجسم 9×18 فوق الأسفلت", () => {
  let count = 0;
  for (const from of PEOPLE_GATES) for (const to of PEOPLE_GATES) {
    if (from === to) continue;
    const route = findPeopleGateRoute(net, from.id, to.id);
    assert.ok(route, from.id + " -> " + to.id);
    assert.ok(validatePeopleRoute(net, route), from.id + " -> " + to.id);
    count++;
  }
  assert.equal(count, 552);
});

test("تحقق المسار يرفض جسمًا خارج الأسفلت ولو كان مركزه داخله", () => {
  // مركز المسار داخل شارع y=38.3 بعد إزاحة الحارة، لكن حافة الجسم
  // 9px تتجاوز الأسفلت؛ فحص نقطة القدم القديم كان سيقبل هذا المسار.
  const route = [
    { point: [20, 37.5], edge: { width: 2.13 } },
    { point: [52.5, 37.5], edge: { width: 2.13 } },
  ];
  assert.equal(validatePeopleRoute(net, route), false);
  const valid = findPeopleGateRoute(net, "market", "palace");
  assert.ok(validatePeopleRoute(net, valid));
});

test("وجهات ثابتة تراعي الفئة وقفل المبنى، بلا عشوائية", () => {
  const person = { category: "family", currentGate: "family_home", scheduleIndex: 0 };
  assert.equal(nextPeopleTarget(person, { level: 1 }).gateId, "palace");
  const locked = { level: 60, lockedBuildingIds: new Set(["palace", "bank"]) };
  assert.equal(nextPeopleTarget(person, locked).gateId, "hospital");
  assert.equal(peopleGateEnabled(PEOPLE_GATE_BY_ID.training_center, { level: 1 }), false);
  assert.equal(peopleGateEnabled(PEOPLE_GATE_BY_ID.training_center, { level: 30 }), true);
  assert.equal(peopleGateEnabled(PEOPLE_GATE_BY_ID.training_center,
    { level: 60, unlockedBuildingIds: new Set(["hospital"]) }), false,
    "قائمة السيرفر للمفتوح تحسم، وبلوغ المستوى لا يفتح غير المنفذ");
  const src = readFileSync(new URL("../src/people-gates.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /Math\.random/);
});

test("محاكاة 12 شخصًا: 8 نشطين كحد أقصى وطابور يدخل ولا تجمد", () => {
  const starts = [
    ["family","family_home"],["mercenaries","mercenaries"],["civilian","hospital"],
    ["bikers","bikers"],["family","palace"],["mercenaries","range"],
    ["civilian","bank"],["family","casino"],["bikers","garage"],
    ["mercenaries","port"],["civilian","court"],["family","police"],
  ];
  const sim = new PeopleGateSim(net, starts.map(([category, startGate], i) => ({
    id: "p" + i, category, startGate, speed: 26 + (i % 5), scheduleIndex: i,
  })), { level: 60 });
  assert.equal(sim.agents.length, PEOPLE_MAX_TOTAL);
  assert.equal(sim.activeCount(), PEOPLE_MAX_ACTIVE);
  assert.equal(sim.activationQueue.length, PEOPLE_MAX_TOTAL - PEOPLE_MAX_ACTIVE);
  assert.ok(sim.agents.filter(a => !a.active)
    .every(a => a.state === "QUEUED" && a.waitReason === "activation-queue"));
  assert.ok(sim.agents.every(a => a.adult));
  assert.ok(sim.agents.every(a => a.weaponVisible === (a.category === "mercenaries")));
  let distanceAt5000 = 0;
  const everActive = new Set(sim.agents.filter(a => a.active).map(a => a.id));
  let maxActive = sim.activeCount();
  for (let i = 0; i < 6000; i++) {
    sim.step(0.1);
    maxActive = Math.max(maxActive, sim.activeCount());
    for (const agent of sim.agents) if (agent.active) everActive.add(agent.id);
    assertBodiesSafe(sim);
    if (i === 4999)
      distanceAt5000 = sim.agents.reduce((sum, a) => sum + a.distanceTravelled, 0);
  }
  assert.equal(maxActive, PEOPLE_MAX_ACTIVE, "الحد مطبق طوال المحاكاة");
  assert.equal(everActive.size, PEOPLE_MAX_TOTAL,
    "كل المنتظرين دخلوا النظام بعد تحرير أماكن");
  const finalDistance = sim.agents.reduce((sum, a) => sum + a.distanceTravelled, 0);
  assert.ok(finalDistance - distanceAt5000 > 1000,
    "الحركة مستمرة في آخر 100 ثانية لا تجمد عند البوابات والتقاطعات");
  for (const agent of sim.agents) {
    assert.ok(agent.completedTrips >= 5,
      agent.id + " أكمل رحلات فعلية: " + agent.completedTrips);
    assert.ok(agent.distanceTravelled > 5000,
      agent.id + " مسافة فعلية: " + agent.distanceTravelled);
    assert.ok(agent.maxBlockedSeconds <= 20,
      agent.id + " أطول انتظار متصل: " + agent.maxBlockedSeconds);
    assert.ok(agent.maxQueueWaitSeconds <= 60,
      agent.id + " أطول انتظار طابور تفعيل: " + agent.maxQueueWaitSeconds);
  }
});

test("الواجهة وWorker يحتويان نفس نسخة محرك البوابات", () => {
  assert.match(ui, /PEOPLE_GATES/);
  assert.match(ui, /PeopleGateSim/);
  assert.match(ui, /initPeople3D/);
  assert.doesNotMatch(ui, /WALK_NODES|WALK_EDGES/);
  assert.doesNotMatch(ui, /peopleLayer/);
  // نفس تحويل tools/sync-ui.py: حذف import/export فقط، ثم يجب أن
  // يظهر مصدر المحرك حرفيًا داخل الواجهة، والواجهة حرفيًا داخل Worker.
  const embeddedEngine = peopleSource
    .replace(/^import .*;$/gm, "")
    .replace(/^export /gm, "");
  assert.ok(ui.includes(embeddedEngine), "محرك الواجهة مطابق لمصدر people-gates.js");
  assert.ok(worker.includes(ui), "Worker يضم نفس واجهة ومحرك ui.html");
  for (const text of [peopleSource, ui, worker]) {
    assert.doesNotMatch(text, /PEOPLE_MIN_CENTER_GAP_PX/);
    assert.match(text, /PEOPLE_BODY_LENGTH_PX = 18/);
  }
  assert.equal((peopleSource.match(/this\.externalWaitIds = new Set\(\);/g) || []).length, 1,
    "تهيئة externalWaitIds مرة واحدة فقط");
  assert.match(ui, /new PeopleCollisionValidator\(roadNet/);
  assert.match(ui, /peopleState\.collisionValidationVersion=validator\.version/);
  assert.match(ui, /peopleState\.collisionValidationError=validator\.error/);
  assert.match(peopleSource, /this\.collisionOk = !!\(this\.gatesValid && this\.routesValid\)/,
    "collisionOk لا يكتفي بالبوابات بل يشترط صلاحية المسارات");
  assert.match(ui, /peopleState\.currentMinCenterGapPx/);
  assert.match(ui, /peopleState\.minCenterGapEverPx/);
  assert.match(ui, /w\.group\.visible=!!w\.agent\.active&&/);
});

test("لقاء الشخصيات: Idle محجوز ثم استئناف بلا تداخل أجسام", () => {
  const sim = new PeopleGateSim(net, [
    { id: "a", category: "family", startGate: "residence", speed: 28, scheduleIndex: 2 },
    { id: "b", category: "family", startGate: "residence", speed: 28, scheduleIndex: 2 },
    { id: "c", category: "family", startGate: "residence", speed: 40, scheduleIndex: 2 },
  ], { level: 60 });
  const [a, b, c] = sim.agents;
  // الثلاثة يبدأون داخل المبنى نفسه؛ يخرجون تباعًا بلا تداخل عند البوابة.
  for (const [agent, x] of [[a, 50], [b, 52], [c, 47]]) {
    agent.pos = [x, 26.2]; agent.centerPos = [x, 26.2]; agent.heading = 0;
    agent.idleRemaining = 10;
  }
  // التفعيل الحقيقي من بوابة واحدة يخرجهم تباعًا؛ هنا نثبت وضع
  // اللقاء يدويًا بعد تفعيل الثلاثة لاختبار الحجز نفسه.
  sim.activationQueue.length = 0;
  for (const agent of sim.agents) {
    agent.active = true; agent.state = "IDLE"; agent.insideGate = null;
    agent.waitReason = null;
  }
  assert.ok(sim.agents.every(agent => agent.active));
  for (const agent of sim.agents) { agent.idleRemaining = 0; assert.ok(sim.assign(agent)); }
  // الثلاثة على مسار المسكن إلى المستشفى: b في المقدمة، ثم a، ثم c
  // خلفهما بمسافة تسمح له بالوصول إلى حجز اللقاء والانتظار عنده.
  for (const [agent, x] of [[a, 50], [b, 52], [c, 47]]) {
    agent.segDist = (x - 27) * 11.52;
    const pose = sim._posAt(agent, 0, agent.segDist);
    agent.pos = pose.pos; agent.centerPos = pose.center; agent.heading = pose.heading;
  }
  assertBodiesSafe(sim);
  const beforeA = a.pos.slice(), beforeB = b.pos.slice();
  assert.equal(sim.startMeeting("a", "b", 1), true);
  assert.equal(a.state, "IDLE"); assert.equal(b.state, "IDLE");
  const center = a.meetingCenter.slice(), radius = a.meetingRadiusPx;
  assert.ok(radius >= 32);
  let thirdWaited = false;
  for (let i = 0; i < 9; i++) {
    sim.step(0.1);
    assert.deepEqual(a.pos, beforeA); assert.deepEqual(b.pos, beforeB);
    assert.ok(Math.hypot((c.pos[0]-center[0])/100*1152, (c.pos[1]-center[1])/100*2048) >= radius - 0.01,
      "ثالثة دخلت مساحة اللقاء");
    thirdWaited ||= c.waitReason === "meeting-reservation";
    assertBodiesSafe(sim);
  }
  assert.ok(thirdWaited, "الشخصية الثالثة انتظرت عند حجز اللقاء");
  sim.step(0.1); sim.step(0.1);
  assert.equal(a.meetingRemaining, 0); assert.equal(b.meetingRemaining, 0);
  assert.equal(a.meetingCenter, null); assert.equal(b.meetingCenter, null);
  assert.equal(a.state, "WALKING"); assert.equal(b.state, "WALKING");
  for (let i = 0; i < 60; i++) { sim.step(0.1); assertBodiesSafe(sim); }
  assert.ok(a.distanceTravelled > 0 && b.distanceTravelled > 0,
    "حركة فعلية بعد تحرير الحجز");
  assert.ok(c.distanceTravelled > 0, "الثالثة استأنفت بعد اللقاء");
});

test("انتظار عند بوابة مشغولة بلا تداخل ثم وصول بعد تحررها", () => {
  const sim = new PeopleGateSim(net, [
    { id: "a", category: "civilian", startGate: "hospital", speed: 28, scheduleIndex: 0 },
    { id: "b", category: "family", startGate: "residence", speed: 40, scheduleIndex: 2 },
  ], { level: 60 });
  const [a, b] = sim.agents;
  a.idleRemaining = 5;
  b.idleRemaining = 0; assert.ok(sim.assign(b));
  b.segDist = (52 - 27) * 11.52;
  const bPose = sim._posAt(b, 0, b.segDist);
  b.pos = bPose.pos; b.centerPos = bPose.center; b.heading = bPose.heading;
  let waited = false;
  for (let i = 0; i < 300 && !(b.currentGate === "hospital" && b.state === "QUEUED"); i++) {
    sim.step(0.1);
    waited ||= ["gate-queue", "collision-avoidance", "intersection-reservation"].includes(b.waitReason);
    assertBodiesSafe(sim);
  }
  assert.ok(waited, "المنتظر وقف قبل جسم شاغل البوابة");
  assert.equal(b.currentGate, "hospital");
  assert.equal(b.state, "QUEUED");
  assert.equal(b.insideGate, "hospital");
  assert.deepEqual(b.pos, PEOPLE_GATE_BY_ID.hospital.entryPoint);
  assert.ok(a.distanceTravelled > 0, "شاغل البوابة غادر فحررها");
  assert.ok(b.completedTrips >= 1);
});


test("مؤشرا أقل مسافة: الحالي لآخر إطار والتاريخي لا يرتفع", () => {
  const sim = new PeopleGateSim(net, [
    { id: "a", category: "family", startGate: "residence" },
    { id: "b", category: "family", startGate: "hospital" },
  ], { level: 60 });
  const [a, b] = sim.agents;
  sim.externalWaitIds = new Set(["a", "b"]);
  b.pos = [a.pos[0] + 20 / 1152 * 100, a.pos[1]];
  sim.step(0.01);
  assert.ok(Math.abs(sim.currentMinCenterGapPx - 20) < 1e-9);
  assert.ok(Math.abs(sim.minCenterGapEverPx - 20) < 1e-9);
  assert.equal(sim.minCenterGapPx, sim.currentMinCenterGapPx);
  b.pos = [a.pos[0] + 100 / 1152 * 100, a.pos[1]];
  sim.step(0.01);
  assert.ok(Math.abs(sim.currentMinCenterGapPx - 100) < 1e-9,
    "الحالي يعاد حسابه كل إطار");
  assert.ok(Math.abs(sim.minCenterGapEverPx - 20) < 1e-9,
    "التاريخي يحتفظ بالأقل منذ البداية");
});

test("حجز التقاطع موحد: تراجع ودوران وتقدم لا يدخلون حجز غيرهم", () => {
  const sim = new PeopleGateSim(net, [
    { id: "a", category: "family", startGate: "family_home", speed: 28, scheduleIndex: 0 },
    { id: "b", category: "family", startGate: "palace", speed: 28, scheduleIndex: 0 },
  ], { level: 60 });
  const [a, b] = sim.agents;
  a.idleRemaining = 0; assert.ok(sim.assign(a));
  assert.equal(a.targetGate, "palace");
  const waypoint = a.route[1].point;
  const zoneKey = sim._zoneKey(waypoint);
  const place = (segDist) => {
    a.seg = 1; a.segDist = segDist;
    const pose = sim._posAt(a, a.seg, a.segDist);
    a.pos = pose.pos; a.centerPos = pose.center; a.heading = pose.heading;
  };
  // تراجع من خارج المنطقة إلى داخلها وهي محجوزة لـb: مرفوض ولا حركة.
  place(30);
  sim.zones.set(zoneKey, b.id);
  a.blockedById = b.id; a.blockedSeconds = 3; b.blockedById = a.id;
  const retreat = sim._retreatPosition(a, a.speed * 0.1);
  assert.equal(sim._zoneBlocker(a, retreat.at.pos), b.id);
  const beforeRetreat = a.pos.slice();
  assert.equal(sim._tryYieldRetreat(a, 0.1), false);
  assert.deepEqual(a.pos, beforeRetreat);
  // تقدم إلى منطقة التقاطع التالي المحجوزة مرفوض بالسبب نفسه.
  const nextWaypoint = a.route[2].point;
  sim.zones.set(sim._zoneKey(nextWaypoint), b.id);
  place(a.lens[1] - 34);
  const advance = sim._advancePosition(a, a.speed * 0.5);
  assert.deepEqual(sim._candidateBlocker(a, advance.at.pos, advance.at.heading),
    { reason: "intersection-reservation", blockedById: b.id });
  // دوران داخل منطقة محجوزة لغيره مرفوض، وبعد تحريرها ينجح.
  place(10);
  a.heading = 0;
  assert.equal(sim._tryTurnInPlace(a, -Math.PI / 2, 0.1), false);
  assert.equal(a.heading, 0);
  sim.zones.delete(zoneKey);
  assert.equal(sim._tryTurnInPlace(a, -Math.PI / 2, 0.1), true);
  assert.ok(a.heading < 0);
  // التراجع خروجًا من منطقة محجوزة مسموح حتى لا يُحبس داخلها:
  // قبل التقاطع على المقطع السابق، والتراجع يبعده عن مركز المنطقة.
  a.seg = 0; a.segDist = a.lens[0] - 10;
  const exitPose = sim._posAt(a, a.seg, a.segDist);
  a.pos = exitPose.pos; a.centerPos = exitPose.center; a.heading = exitPose.heading;
  sim.zones.set(zoneKey, b.id);
  a.blockedById = b.id; a.blockedSeconds = 3; b.blockedById = a.id;
  a.yieldCooldown = 0;
  assert.equal(sim._tryYieldRetreat(a, 0.1), true);
  assert.ok(a.segDist < a.lens[0] - 10);
});

test("بناء Worker وتحميل الصفحة: محرك مطابق وسكربت سليم بلا تعريفات مكررة", async () => {
  const { default: workerModule } = await import("../src/worker.js");
  const response = await workerModule.fetch(new Request("https://dondaro.test/"), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  const html = await response.text();
  const embeddedEngine = peopleSource
    .replace(/^import .*;$/gm, "")
    .replace(/^export /gm, "");
  assert.ok(html.includes(embeddedEngine), "الصفحة المحملة تحتوي محرك البوابات نفسه");
  assert.match(html, /new PeopleCollisionValidator\(roadNet/);
  assert.match(html, /peopleState\.collisionValidationVersion=validator\.version/);
  for (const text of [ui, worker]) {
    assert.equal((text.match(/class PeopleGateSim/g) || []).length, 1);
    assert.equal((text.match(/const PEOPLE_MAX_ACTIVE = 8;/g) || []).length, 1);
    assert.equal((text.match(/new PeopleCollisionValidator\(roadNet/g) || []).length, 1);
  }
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script),
    "تجميع سكربت الواجهة بلا خطأ صياغة أو تعريف مكرر");
});


test("دخول المبنى وخروج إعادة التفعيل من موضع البوابة وفحص أول خطوة", () => {
  const starts = [
    ["family","family_home"],["mercenaries","mercenaries"],["civilian","hospital"],
    ["bikers","bikers"],["family","palace"],["mercenaries","range"],
    ["civilian","bank"],["family","casino"],["bikers","garage"],
  ];
  const sim = new PeopleGateSim(net, starts.map(([category, startGate], i) => ({
    id: "p" + i, category, startGate, speed: 28, scheduleIndex: i,
  })), { level: 60 });
  const queued = sim.agents[8];
  assert.equal(queued.active, false);
  assert.equal(queued.insideGate, "garage");
  assert.deepEqual(queued.pos, PEOPLE_GATE_BY_ID.garage.entryPoint);
  const plan = sim._activationPlan(queued);
  assert.ok(plan.firstPose, "خطة خروج بأول خطوة على المسار");
  assert.deepEqual(plan.exitPos, PEOPLE_GATE_BY_ID.garage.exitPoint);
  // شاغل عند وضعية أول خطوة يمنع التفعيل ولو كان موضع الوقوف نفسه حرًا.
  const blocker = sim.agents[0];
  blocker.pos = plan.firstPose.pos.slice();
  blocker.heading = plan.firstPose.heading;
  assert.equal(sim._canActivate(queued), false,
    "أول حركة خروج محجوبة فلا تفعيل");
  blocker.pos = PEOPLE_GATE_BY_ID.family_home.exitPoint.slice();
  blocker.heading = 0;
  assert.equal(sim._canActivate(queued), true);
  sim._deactivate(sim.agents[1]);
  assert.equal(sim._promoteQueued(), 1);
  assert.equal(queued.active, true);
  assert.equal(queued.insideGate, null);
  assert.deepEqual(queued.pos, PEOPLE_GATE_BY_ID.garage.exitPoint);
  assert.equal(queued.heading, plan.heading);
  // الوصول ينقل الشخصية إلى entryPoint ويحرر مكان النشاط.
  queued.idleRemaining = 0;
  assert.ok(sim.assign(queued));
  queued.seg = queued.lens.length - 1;
  queued.segDist = queued.lens[queued.seg] - 1;
  const pose = sim._posAt(queued, queued.seg, queued.segDist);
  queued.pos = pose.pos; queued.centerPos = pose.center;
  queued.heading = pose.heading;
  const target = queued.targetGate;
  // إبعاد شاغل بوابة الوصول لعزل سلوك الدخول نفسه.
  for (const other of sim.agents) {
    if (other !== queued && other.active) {
      other.pos = PEOPLE_GATE_BY_ID.family_home.exitPoint.slice();
      other.heading = 0;
    }
  }
  for (let i = 0; i < 20 && queued.active; i++) sim.step(0.1);
  assert.equal(queued.active, false);
  assert.equal(queued.currentGate, target);
  assert.equal(queued.insideGate, target);
  assert.deepEqual(queued.pos, PEOPLE_GATE_BY_ID[target].entryPoint);
  assert.ok(peopleBodyInsideRoad(net, queued.pos, queued.heading));
});

test("عدالة طابور التفعيل: تجاوز محدود ثم حجز المكان لرأس الطابور", () => {
  const starts = [
    ["family","family_home"],["mercenaries","mercenaries"],["civilian","hospital"],
    ["bikers","bikers"],["family","palace"],["mercenaries","range"],
    ["civilian","bank"],["family","casino"],["bikers","garage"],
    ["mercenaries","port"],
  ];
  const sim = new PeopleGateSim(net, starts.map(([category, startGate], i) => ({
    id: "p" + i, category, startGate, speed: 28, scheduleIndex: i,
  })), { level: 60 });
  const head = sim.agents[8], blocker = sim.agents[0];
  blocker.pos = head.exitPos.slice(); blocker.heading = 0;
  assert.equal(sim._canActivate(head), false);
  while (head.activationSkips < PEOPLE_QUEUE_MAX_SKIPS) {
    const victim = sim.agents.find(a => a.active && a !== blocker && a !== head);
    victim.idleRemaining = 0;
    sim._deactivate(victim);
    assert.equal(sim._promoteQueued(), 1, "منتظر آخر يدخل مؤقتًا");
    assert.equal(head.active, false);
  }
  assert.equal(head.activationSkips, PEOPLE_QUEUE_MAX_SKIPS);
  const victim = sim.agents.find(a => a.active && a !== blocker && a !== head);
  victim.idleRemaining = 0;
  sim._deactivate(victim);
  assert.equal(sim._promoteQueued(), 0,
    "بعد حد التجاوز يُحجز المكان الشاغر لرأس الطابور وحده");
  assert.equal(sim.activeCount(), PEOPLE_MAX_ACTIVE - 1);
  blocker.pos = PEOPLE_GATE_BY_ID.family_home.exitPoint.slice();
  assert.equal(sim._promoteQueued(), 1);
  assert.equal(head.active, true, "رأس الطابور يدخل أولًا فور إتاحة خروجه");
});

test("collisionOk: استثناء يكمل بفشل ونتيجة شبكة قديمة لا تطبق", () => {
  const gates = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }];
  const scheduled = [];
  let calls = 0;
  const validator = new PeopleCollisionValidator({ name: "old" }, {
    gates,
    validateGate: () => true,
    findRoute: () => {
      calls++;
      if (calls > 16) throw new Error("route exploded");
      return [{ point: [0, 0] }, { point: [1, 1] }];
    },
    validateRoute: () => true,
    schedule: callback => scheduled.push(callback),
  });
  validator.start({ name: "old" });
  assert.equal(validator.status, "pending");
  assert.equal(validator.collisionOk, false);
  scheduled.shift()();
  assert.equal(validator.status, "complete");
  assert.equal(validator.routesValid, false);
  assert.equal(validator.collisionOk, false);
  assert.match(validator.error, /route exploded/);

  const scheduled2 = [];
  const versioned = new PeopleCollisionValidator({ name: "old" }, {
    gates,
    validateGate: () => true,
    findRoute: netArg => netArg.name === "new"
      ? [{ point: [0, 0] }, { point: [1, 1] }] : null,
    validateRoute: () => true,
    schedule: callback => scheduled2.push(callback),
  });
  const oldVersion = versioned.start({ name: "old" });
  // أول دفعة للشبكة القديمة فشلت فورًا بلا route؛ نعيد سيناريو pending
  // بشبكة صالحة ثم نبدلها قبل الدفعة التالية.
  versioned.findRoute = () => [{ point: [0, 0] }, { point: [1, 1] }];
  const pendingVersion = versioned.start({ name: "old-valid" });
  assert.equal(versioned.status, "pending");
  const newVersion = versioned.invalidate({ name: "new" });
  assert.ok(newVersion > pendingVersion && pendingVersion > oldVersion);
  assert.equal(versioned.status, "pending");
  scheduled2.shift()(); // دفعة الإصدار القديم: يجب تجاهلها
  assert.equal(versioned.version, newVersion);
  assert.equal(versioned.status, "pending");
  scheduled2.shift()(); // دفعة الشبكة الجديدة تكمل
  assert.equal(versioned.status, "complete");
  assert.equal(versioned.routesValid, true);
  assert.equal(versioned.collisionOk, true);
  assert.equal(versioned.error, null);
});

test("تقاطعات متقاربة: ترتيب وسرعات وdt مختلفة بلا حجب غير محدد", () => {
  const base = [
    ["family","family_home",0],["family","palace",0],
    ["civilian","hospital",0],["family","range",5],
    ["civilian","court",2],["family","residence",2],
    ["mercenaries","port",3],["bikers","garage",1],
  ];
  for (const [dt, reversed, speedBase] of [
    [0.05, false, 22], [0.1, true, 30], [0.2, false, 38], [0.1, false, 18],
  ]) {
    const starts = reversed ? [...base].reverse() : base;
    const sim = new PeopleGateSim(net, starts.map(
      ([category, startGate, scheduleIndex], i) => ({
        id: "p" + i, category, startGate, scheduleIndex,
        speed: speedBase + (i % 4) * 4,
      })), { level: 60 });
    const steps = Math.round(240 / dt);
    for (let step = 0; step < steps; step++) {
      sim.step(dt);
      assertBodiesSafe(sim);
    }
    for (const agent of sim.agents) {
      assert.ok(agent.completedTrips >= 1,
        `dt=${dt} ${agent.id} أكمل رحلة`);
      assert.ok(agent.maxBlockedSeconds <= 20,
        `dt=${dt} ${agent.id} أطول حجب ${agent.maxBlockedSeconds}`);
    }
    // الحجوزات لا تبقى بلا صاحب نشط قريب منها.
    for (const [key, ownerId] of sim.zones) {
      const owner = sim.agents.find(a => a.id === ownerId);
      assert.ok(owner && owner.active, "حجز بلا صاحب نشط " + key);
    }
  }
});
