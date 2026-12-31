// البحث عن المسارات: A* على شبكة خطوط المنتصف الصالحة، تحقق هندسي
// كامل (validatePath)، ولا بديل عشوائي عند تعذر المسار.
import { dist, roadMaskAt, toPx, footprintInsideRoad } from "./road-centerline.js";
import { VEHICLE_CONFIG, VehicleSim } from "./vehicle-system.js";

// أقرب نقطة على خط منتصف مقطع صالح (بوابة خروج من مبنى/وجهة).
// الإسقاط والمسافة بالبكسل الفعلي 1152×2048، وmaxDist بالبكسل
// (الافتراضي 161px ≈ 14% من عرض الخريطة).
export function nearestRoadPoint(net, p, maxDist = 161, vehicle = null) {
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
export function footprintFits(edgeWidth, vehicle, margin = VEHICLE_CONFIG.safetyMargin) {
  return vehicle.width + 2 * margin <= edgeWidth;
}

// A* على شبكة المقاطع الصالحة، مع رفض أي مقطع لا تتسع له بصمة المركبة.
export function findRoute(net, fromPoint, toPoint, vehicle) {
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
export function validatePath(net, path, vehicle = VEHICLE_CONFIG.bike) {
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

export function getRoadPath(net, from, to, vehicle = VEHICLE_CONFIG.bike) {
  const route = findRoute(net, from, to, vehicle);
  if (!route) return null;
  if (!validatePath(net, route, vehicle)) {
    if (typeof console !== "undefined")
      console.error("DONDARO RoadSystem: مسار فشل التحقق الهندسي", from, to);
    return null;
  }
  return route;
}
