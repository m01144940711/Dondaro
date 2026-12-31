// خطوط منتصف الطرق: Skeletonization (Zhang-Suen thinning) على الـ
// Binary Mask لاستخراج هيكل بعرض بكسل واحد، وبناء شبكة المقاطع
// المستخرجة هندسيًا (src/road-network.json) وقناع طريق للاستعلام.

const key = (p) => p[0].toFixed(3) + "," + p[1].toFixed(3);
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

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
  return { nodes, adj, edges, mapSize: data.map_size };
}

// قناع طريق هندسي: نسبة بُعد النقطة عن خط منتصف أقرب مقطع صالح
// إلى نصف عرضه؛ <=1 داخل الأسفلت، وقريب من صفر على المنتصف بالضبط.
export function roadMaskAt(net, x, y) {
  let best = Infinity, bestEdge = null;
  const aspect = net.mapSize[0] / net.mapSize[1];
  for (const e of net.edges) {
    const a = net.nodes[e.a], b = net.nodes[e.b];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = a[0] + dx * t, qy = a[1] + dy * t;
    const d = Math.hypot(x - qx, (y - qy) / aspect);
    const ratio = d / (e.width / 2);
    if (ratio < best) { best = ratio; bestEdge = e; }
  }
  return { inside: best <= 1, ratio: best, edge: bestEdge };
}

export function isRoad(net, x, y) {
  if (!isFinite(x) || !isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100)
    return false;
  return roadMaskAt(net, x, y).inside;
}
