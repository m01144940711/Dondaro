// شبكة بوابات ومسارات أشخاص DONDARO: بوابة لبوابة على الأسفلت فقط.
// يعيد استخدام A* الحالي، بلا اختيار جار أو وجهة عشوائي.
import { dist, roadMaskAt, toPx, fromPx, pctWidthToPx, footprintCorners } from "./road-centerline.js";
import { findRoute } from "./road-pathfinder.js";

// بصمة جسم الشخص عند مرجع خريطة 1152px: عرض 9px عمودي على اتجاه
// المشي وطول 18px على اتجاه المشي. القيم هنا % من عرض الخريطة،
// وهي الوحدة التي تستخدمها هندسة الطرق والمركبات.
export const PEOPLE_BODY_WIDTH_PX = 9;
export const PEOPLE_BODY_LENGTH_PX = 18;
export const PEOPLE_BODY_SAFETY_GAP_PX = 1;
export const PEOPLE_FOOTPRINT = Object.freeze({
  width: PEOPLE_BODY_WIDTH_PX / 1152 * 100,
  length: PEOPLE_BODY_LENGTH_PX / 1152 * 100,
});
export const PEOPLE_MAX_TOTAL = 12;
export const PEOPLE_MAX_ACTIVE = 8;
// عدالة طابور التفعيل: يجوز تجاوز منتظر محجوب مؤقتًا حتى لا يعطل
// النظام كله، لكن بعد حد التجاوز أو الانتظار يُحجز أول مكان شاغر له
// وحده، فلا يتأخر بلا حد بسبب ظروف بوابته.
export const PEOPLE_QUEUE_MAX_SKIPS = 8;
export const PEOPLE_QUEUE_AGING_SECONDS = 20;
export const PEOPLE_EXIT_FIRST_STEP_PX = 12;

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
export const PEOPLE_GATES = Object.freeze(GATE_ROWS.map((r, i) => Object.freeze({
  n: i + 1, id: r[0], buildingId: r[1], x: r[2], y: r[3],
  point: Object.freeze([r[2], r[3]]),
  // موضع دخول/انتظار وخروج واضح لكل بوابة على مركز الأسفلت المعتمد.
  // الإخفاء وحده لا يعني دخول المبنى: عند الوصول تنقل الشخصية إلى
  // entryPoint، وعند إعادة التفعيل تبدأ من exitPoint باتجاه مسارها.
  entryPoint: Object.freeze([r[2], r[3]]),
  exitPoint: Object.freeze([r[2], r[3]]),
  allowedPersonTypes: Object.freeze(r[4].slice()),
  unlockLevel: r[5],
  // مراجعة بصرية 2027-01-01 على map-v333: كل النقاط على أسفلت بجوار مبناها.
  // هذا إثبات موضع على الطريق فقط، وليس اعتماد محمد لمحاذاة مدخل بعينه؛
  // الاعتماد الصريح الوحيد المسجل هو بوابة المستشفى.
  entranceAlignment: r[0] === "hospital"
    ? "APPROVED_BY_MOHAMED"
    : "VISUALLY_CHECKED_ON_ASPHALT_ENTRANCE_UNAPPROVED",
})));
export const PEOPLE_GATE_BY_ID = Object.freeze(Object.fromEntries(PEOPLE_GATES.map(g => [g.id, g])));

// جداول وجهات ثابتة لكل فئة؛ تُصفّى وقت التشغيل بحالة فتح المبنى.
export const PEOPLE_SCHEDULES = Object.freeze({
  family: Object.freeze(["family_home","palace","bank","hospital","bikers","casino","court","garage","tower","police","port","range","family_home"]),
  bikers: Object.freeze(["bikers","hospital","garage","port","bikers"]),
  mercenaries: Object.freeze(["mercenaries","hospital","palace","port","range","mercenaries"]),
  civilian: Object.freeze(["hospital","bank","casino","court","police","hospital"]),
});

export function peopleGateEnabled(gate, opts = {}) {
  if (!gate) return false;
  if (opts.lockedBuildingIds && opts.lockedBuildingIds.has(gate.buildingId)) return false;
  // قائمة المباني المفتوحة من السيرفر مصدر حقيقة: غياب المبنى منها
  // يعني مقفولًا حتى لو بلغ اللاعب مستوى الفتح وكانت وظيفته غير منفذة.
  if (opts.unlockedBuildingIds) return opts.unlockedBuildingIds.has(gate.buildingId);
  const level = Number.isFinite(opts.level) ? opts.level : 1;
  return gate.unlockLevel === null || level >= gate.unlockLevel;
}

export function validatePeopleGate(net, gate) {
  if (!gate || !Number.isFinite(gate.x) || !Number.isFinite(gate.y)) return false;
  const m = roadMaskAt(net, gate.x, gate.y);
  return m.inside && m.distPx <= 0.01;
}

// أركان مستطيل الجسم الموجّه 9×18 بإحداثيات % من الخريطة.
export function peopleBodyCorners(pos, heading) {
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
export function peopleBodyInsideRoad(net, pos, heading) {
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
export function peopleBodiesOverlap(aPos, aHeading, bPos, bHeading,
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

export function findPeopleGateRoute(net, fromGateId, toGateId) {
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

export function validatePeopleRoute(net, route, laneOffsetPx = 6) {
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

export function peopleLaneOffsetPx(edge, wanted = 6) {
  if (!edge || !Number.isFinite(edge.width)) return 0;
  // نصف عرض الأسفلت ناقص نصف عرض الجسم 4.5px وهامش 1px.
  return Math.max(0, Math.min(wanted, pctWidthToPx(edge.width) / 2 - 5.5));
}


// فحص غير متزامن لصلاحية البوابات وكل المسارات الموجهة. رقم الإصدار
// يمنع نتيجة فحص قديم من الكتابة فوق حالة شبكة طرق أحدث، وأي استثناء
// ينهي الفحص بحالة complete وفشل صريح بدل بقائه pending للأبد.
export class PeopleCollisionValidator {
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

export function nextPeopleTarget(person, opts = {}) {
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
export class PeopleGateSim {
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
