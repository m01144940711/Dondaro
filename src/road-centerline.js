// خطوط منتصف الطرق: Skeletonization (Zhang-Suen thinning) على الـ
// Binary Mask لاستخراج هيكل بعرض بكسل واحد، وبناء شبكة المقاطع
// المستخرجة هندسيًا (src/road-network.json) وقناع طريق للاستعلام.

const key = (p) => p[0].toFixed(3) + "," + p[1].toFixed(3);
// أبعاد صورة الخريطة الفعلية: كل المسافات والسرعات والأطوال بالبكسل،
// لأن 1% أفقي = 11.52px بينما 1% رأسي = 20.48px؛ حسابها بوحدات %
// كان يشوّه المسافات الرأسية بنسبة 2048/1152.
export const MAP_W = 1152;
export const MAP_H = 2048;
export const toPx = (p) => [p[0] / 100 * MAP_W, p[1] / 100 * MAP_H];
export const fromPx = (p) => [p[0] / MAP_W * 100, p[1] / MAP_H * 100];
export const pctWidthToPx = (v) => v / 100 * MAP_W;
// مسافة إقليدية بالبكسل الفعلي بين نقطتين بإحداثيات %.
export const dist = (a, b) => {
  const A = toPx(a), B = toPx(b);
  return Math.hypot(B[0] - A[0], B[1] - A[1]);
};

// ترقيق Zhang-Suen: يحذف بكسلات الحافة تكراريًا حتى يبقى الهيكل
// المركزي (خط المنتصف) بعرض بكسل واحد دون قطع الاتصال.
export function skeletonize(maskIn, widthIn, heightIn) {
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
export function centerlinePoints(skel) {
  const pts = [];
  for (let y = 0; y < skel.height; y++) for (let x = 0; x < skel.width; x++)
    if (skel.skeleton[y * skel.width + x])
      pts.push([x / skel.width * 100, y / skel.height * 100]);
  return pts;
}

// شبكة: عقد = تقاطعات/نهايات المقاطع الصالحة فقط، حواف = المقاطع.
export function buildNetwork(data) {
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
export function roadMaskAt(net, x, y) {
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
export function footprintCorners(center, heading, vehicle, margin = 0) {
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
export function footprintInsideRoad(net, center, heading, vehicle, margin = 0) {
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

export function isRoad(net, x, y) {
  if (!isFinite(x) || !isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100)
    return false;
  return roadMaskAt(net, x, y).inside;
}
