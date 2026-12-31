#!/usr/bin/env python3
"""استخراج شبكة طرق DONDARO هندسيًا من صورة الخريطة الفعلية v3.33.

الطريقة (لا إحداثيات مخترعة):
1. درجة أسفلت لكل بكسل: داكن/متوسط الإضاءة ومنخفض التشبع (الأسفلت الليلي
   في الخريطة رمادي مزرقّ، بينما المباني ذهبية/دافئة والخضرة مشبعة).
2. ممرات بحث ضيقة بين قطع المباني الـ24 (من BUILDING_POLYGONS في
   src/ui.html): الشارع لا يمكن أن يكون داخل قطعة مبنى، فالبحث داخل
   الفجوات بين القطع فقط.
3. داخل كل ممر: بروفايل إسقاط (متوسط درجة الأسفلت على طول الممر)،
   خط المنتصف = ذروة البروفايل، وعرض الطريق = امتداد المنطقة التي
   تتجاوز 60% من الذروة.
4. كل مقطع بين تقاطعين يُتحقق منه بعينات على خط منتصفه في الصورة
   الأصلية بدقتها الكاملة؛ المقطع ضعيف الثقة يُسجَّل غير صالح ولا
   تستخدمه المركبات.
الناتج: src/road-network.json بإحداثيات نسبية % من صورة الخريطة.
"""
import colorsys
import json
import re
import statistics
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "assets/v333/map-v333.webp"
UI = ROOT / "src/ui.html"
OUT = ROOT / "src/road-network.json"

img = Image.open(MAP).convert("RGB")
W, H = img.size
PX = img.load()


def asphalt_score(c):
    r, g, b = (v / 255 for v in c)
    _h, s, v = colorsys.rgb_to_hsv(r, g, b)
    if v > 0.55 or v < 0.04 or s > 0.38:
        return 0.0
    return (1 - s) * (1 - abs(v - 0.28))


def score_at(x_pct, y_pct):
    x = min(W - 1, max(0, int(x_pct / 100 * W)))
    y = min(H - 1, max(0, int(y_pct / 100 * H)))
    return asphalt_score(PX[x, y])


# ممرات البحث من فجوات قطع المباني
ui = UI.read_text(encoding="utf-8")
m = re.search(r"var BUILDING_POLYGONS=(\{.*?\});\nvar hotspotSig", ui, re.S)
polys = json.loads(m.group(1))
def corridors(axis):
    """فجوات بين قطع متجاورة في نفس الصف/العمود، مجمّعة عبر الصفوف.

    القطع العريضة (مركز التدريب/المسكن) تسدّ فجوات أعمدة في صفوفها فقط،
    فالفجوة تُحسب داخل كل صف على حدة ثم تُجمّع المراكز المتقاربة."""
    if axis == 1:
        # صفوف المباني نظيفة على محور y: فجوات اتحاد الفترات هي الشوارع
        ivs = sorted((min(p[1] for p in b["polygon"]),
                      max(p[1] for p in b["polygon"])) for b in polys.values())
        merged = []
        for a, b in ivs:
            if merged and a <= merged[-1][1] + 0.05:
                merged[-1] = (merged[-1][0], max(merged[-1][1], b))
            else:
                merged.append((a, b))
        out = [(0.0, merged[0][0])]
        out += [(b1, a2) for (_, b1), (a2, _) in zip(merged, merged[1:])]
        out.append((merged[-1][1], 100.0))
        return [(round(a, 1), round(b, 1)) for a, b in out if b - a >= 0.3]
    other = 1 - axis
    boxes = []
    for b in polys.values():
        boxes.append((
            min(p[axis] for p in b["polygon"]), max(p[axis] for p in b["polygon"]),
            min(p[other] for p in b["polygon"]), max(p[other] for p in b["polygon"])))
    # تجميع القطع في صفوف حسب تقاطع فترات المحور الآخر
    rows = []
    for box in sorted(boxes, key=lambda b: b[2]):
        for row in rows:
            if box[2] < row[0][3] and box[3] > row[0][2]:
                row.append(box)
                break
        else:
            rows.append([box])
    gaps = []
    for row in rows:
        ivs = sorted((b[0], b[1]) for b in row)
        merged = []
        for a, b in ivs:
            if merged and a <= merged[-1][1] + 0.05:
                merged[-1] = (merged[-1][0], max(merged[-1][1], b))
            else:
                merged.append((a, b))
        cand = [(0.0, merged[0][0])]
        cand += [(b1, a2) for (_, b1), (a2, _) in zip(merged, merged[1:])]
        cand.append((merged[-1][1], 100.0))
        gaps += [(a, b) for a, b in cand if b - a >= 0.3]
    # تجميع الفجوات المتقاربة المركز في ممر بحث واحد
    gaps.sort(key=lambda g: (g[0] + g[1]) / 2)
    clusters = []
    for g in gaps:
        c = (g[0] + g[1]) / 2
        if clusters and abs(c - clusters[-1][2]) < 3.0:
            lo, hi, _c, n = clusters[-1]
            clusters[-1] = (min(lo, g[0]), max(hi, g[1]),
                            (clusters[-1][2] * n + c) / (n + 1), n + 1)
        else:
            clusters.append((g[0], g[1], c, 1))
    return [(round(lo, 1), round(hi, 1)) for lo, hi, _c, _n in clusters]


def find_road(lo, hi, vertical):
    """ذروة بروفايل الأسفلت داخل الممر + العرض عند 60% من الذروة."""
    span_lo, span_hi = max(0.0, lo - 1.2), min(100.0, hi + 1.2)
    pts = []
    t = span_lo
    while t <= span_hi + 1e-9:
        if vertical:
            vals = [score_at(t, y / 2) for y in range(8, 197)]
        else:
            vals = [score_at(x / 2, t) for x in range(4, 197)]
        pts.append((round(t, 2), statistics.mean(vals)))
        t += 0.1
    peak_t, peak_v = max(pts, key=lambda p: p[1])
    thresh = peak_v * 0.6
    band = [p[0] for p in pts if p[1] >= thresh]
    # المنطقة المتصلة حول الذروة فقط
    left = peak_t
    for p in reversed([p for p in pts if p[0] <= peak_t]):
        if p[1] >= thresh:
            left = p[0]
        else:
            break
    right = peak_t
    for p in [p for p in pts if p[0] >= peak_t]:
        if p[1] >= thresh:
            right = p[0]
        else:
            break
    return {
        "center": round(peak_t, 2),
        "width": round(max(0.6, right - left), 2),
        "peak_score": round(peak_v, 3),
        "corridor": [round(lo, 1), round(hi, 1)],
    }


v_corridors = corridors(0)
h_corridors = corridors(1)
print("ممرات رأسية:", v_corridors)
print("ممرات أفقية:", h_corridors)

v_roads = [find_road(lo, hi, True) for lo, hi in v_corridors]
h_roads = [find_road(lo, hi, False) for lo, hi in h_corridors]
# إزالة الطرق المتكررة (نفس الذروة من ممرين)
def dedupe(roads):
    out = []
    for r in roads:
        if not any(abs(r["center"] - o["center"]) < 1.5 for o in out):
            out.append(r)
    return sorted(out, key=lambda r: r["center"])

v_roads, h_roads = dedupe(v_roads), dedupe(h_roads)
print("طرق رأسية:", v_roads)
print("طرق أفقية:", h_roads)

# المقاطع بين التقاطعات + تحقق بالعينات على الصورة الأصلية
segments = []
def validate(a, b):
    steps = max(10, int(max(abs(b[0] - a[0]), abs(b[1] - a[1])) * 4))
    vals = [score_at(a[0] + (b[0] - a[0]) * i / steps,
                     a[1] + (b[1] - a[1]) * i / steps) for i in range(steps + 1)]
    return round(statistics.mean(vals), 3), round(
        sum(1 for v in vals if v > 0.15) / len(vals), 3)

CONF_MIN = 0.18


def false_vertical_road(vr):
    """طريق رأسي مركزه خارج ممر الفجوة بين القطع ليس شارعًا.

    خط x=47.4: ممره [46.2, 46.8] فجوة ضيقة في بعض الصفوف فقط،
    وذروة الأسفلت وقعت خارجه عند 47.4 داخل قطع المباني العريضة
    (القصر/البنك/الورشة/السجن...)، فكانت المركبات تظهر فوق
    المباني والنافورة. الطرق الرأسية الحقيقية (8.4/32.1/66.5/94.8)
    مراكزها داخل ممراتها أو على حدها."""
    lo, hi = vr["corridor"]
    return vr["center"] < lo - 0.5 or vr["center"] > hi + 0.5


for vr in v_roads:
    ys_sorted = sorted(h["center"] for h in h_roads)
    for y1, y2 in zip(ys_sorted, ys_sorted[1:]):
        mean, cover = validate([vr["center"], y1], [vr["center"], y2])
        false_road = false_vertical_road(vr)
        segments.append({
            "a": [vr["center"], y1], "b": [vr["center"], y2],
            # العرض موحّد بوحدة % من عرض الخريطة
            "width": vr["width"], "mean_score": mean, "coverage": cover,
            "valid": mean >= CONF_MIN and not false_road,
            "false_vertical_road": false_road,
        })
for hr in h_roads:
    xs_sorted = sorted(v["center"] for v in v_roads)
    for x1, x2 in zip(xs_sorted, xs_sorted[1:]):
        mean, cover = validate([x1, hr["center"]], [x2, hr["center"]])
        segments.append({
            "a": [x1, hr["center"]], "b": [x2, hr["center"]],
            # عرض أفقي مقاس بـ% من الارتفاع -> تحويله لـ% من العرض
            "width": round(hr["width"] * H / W, 2),
            "mean_score": mean, "coverage": cover,
            "valid": mean >= CONF_MIN,
        })

valid = [s for s in segments if s["valid"]]
print(f"مقاطع: {len(segments)}، صالحة: {len(valid)}، غير صالحة: {len(segments)-len(valid)}")
for s in segments:
    if not s["valid"]:
        print("  غير صالح:", s)

network = {
    "map": "assets/v333/map-v333.webp",
    "map_size": [W, H],
    "units": "percent of map image (x: 0-100 left-right, y: 0-100 top-bottom)",
    "method": "asphalt-score projection peaks inside building-plot gap corridors; "
              "width at 60% of peak; per-segment sample validation on full-res image",
    "confidence_threshold": CONF_MIN,
    "vertical_roads": v_roads,
    "horizontal_roads": h_roads,
    "segments": segments,
}
OUT.write_text(json.dumps(network, ensure_ascii=False, indent=1), encoding="utf-8")
print("اتكتب:", OUT)
