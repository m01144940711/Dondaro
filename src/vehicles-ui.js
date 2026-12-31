// طبقة عرض المركبات: SVG حقيقي من أعلى، صغير جدًا على مقاس الخريطة،
// دوران مع اتجاه الشارع، rAF + Delta Time،
// دوريات حراسة قليلة ودراجات تتجول، ومركبات المهمة على نفس النظام.
var raf = typeof window !== 'undefined' && window.requestAnimationFrame ? window.requestAnimationFrame : function(){};
var roadNet = buildNetwork(ROAD_DATA);
var roadSystem = createRoadSystem(roadNet);
var patrolVehicles = [], missionVehicles = [], vehicleRaf = null, vehicleLast = 0;

function vehicleSvg(kind) {
  if (kind === 'bike') return '<svg viewBox="0 0 40 16" width="100%" height="100%">'
    + '<ellipse cx="7" cy="8" rx="6" ry="2.6" fill="#111"/>'
    + '<ellipse cx="33" cy="8" rx="6" ry="2.6" fill="#111"/>'
    + '<path d="M7 8 L17 5 L26 6 L33 8 L25 10 L14 10 Z" fill="#c0272d"/>'
    + '<ellipse cx="19" cy="8" rx="5" ry="3.4" fill="#222"/>'
    + '<circle cx="23" cy="8" r="2.6" fill="#e8c39a"/></svg>';
  return '<svg viewBox="0 0 52 26" width="100%" height="100%">'
    + '<rect x="2" y="4" width="48" height="18" rx="7" fill="#1b2432"/>'
    + '<rect x="14" y="6" width="20" height="14" rx="4" fill="#3d5a80"/>'
    + '<rect x="36" y="7" width="8" height="12" rx="3" fill="#0e141f"/>'
    + '<rect x="6" y="7" width="6" height="12" rx="2" fill="#0e141f"/>'
    + '<rect x="22" y="11" width="8" height="4" rx="2" fill="#e63946"/>'
    + '<circle cx="48" cy="8" r="2" fill="#ffe9a8"/><circle cx="48" cy="18" r="2" fill="#ffe9a8"/></svg>';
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
    + 'width:' + cfg.length + '%;aspect-ratio:' + (kind === 'bike' ? '40/16' : '52/26')
    + ';transform:translate(-50%,-50%);filter:drop-shadow(0 2px 3px rgba(0,0,0,.8))';
  div.innerHTML = vehicleSvg(kind);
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
var PATROL_POINTS = [[8.4, 15.6], [94.8, 26.2], [32.1, 87.4], [66.5, 62.0], [47.4, 15.6], [8.4, 73.8]];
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
var STREET_X = [8.4, 32.1, 47.4, 66.5, 94.8];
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
