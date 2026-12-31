#!/usr/bin/env python3
"""اختبار بصري لشبكة الطرق المستخرجة على صورة خريطة v3.33 نفسها.

يقرأ src/road-network.json، يتحقق أن عينات خطوط منتصف المقاطع الصالحة
درجة أسفلتها أعلى من نقاط قلب المباني، ويرسم Overlay للمراجعة بالعين
في /tmp/dondaro-roads-overlay.png."""
import colorsys
import json
import statistics
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
data = json.loads((ROOT / "src/road-network.json").read_text(encoding="utf-8"))
img = Image.open(ROOT / "assets/v333/map-v333.webp").convert("RGB")
W, H = img.size
PX = img.load()


def score(x, y):
    c = PX[min(W - 1, int(x / 100 * W)), min(H - 1, int(y / 100 * H))]
    r, g, b = (v / 255 for v in c)
    _h, s, v = colorsys.rgb_to_hsv(r, g, b)
    if v > 0.55 or v < 0.04 or s > 0.38:
        return 0.0
    return (1 - s) * (1 - abs(v - 0.28))


valid = [s for s in data["segments"] if s["valid"]]
samples = []
for s in valid:
    for i in range(21):
        t = i / 20
        samples.append(score(s["a"][0] + (s["b"][0] - s["a"][0]) * t,
                             s["a"][1] + (s["b"][1] - s["a"][1]) * t))
# مقارنة عادلة: نفس النقاط مزاحة عموديًا 3% داخل قطع المباني
offset = []
for s in valid:
    vertical = abs(s["a"][0] - s["b"][0]) < 1e-9
    for i in range(21):
        t = i / 20
        x = s["a"][0] + (s["b"][0] - s["a"][0]) * t + (3 if vertical else 0)
        y = s["a"][1] + (s["b"][1] - s["a"][1]) * t + (0 if vertical else 1.7)
        offset.append(score(x, y))
print(f"مقاطع صالحة {len(valid)}، متوسط درجة أسفلت المنتصف "
      f"{statistics.mean(samples):.3f}، مزاح داخل القطع {statistics.mean(offset):.3f}")
assert statistics.mean(samples) > statistics.mean(offset) + 0.05

draw = ImageDraw.Draw(img)
for s in data["segments"]:
    a = (s["a"][0] / 100 * W, s["a"][1] / 100 * H)
    b = (s["b"][0] / 100 * W, s["b"][1] / 100 * H)
    draw.line([a, b], fill=(0, 255, 120) if s["valid"] else (255, 40, 40), width=5)
img.resize((576, 1024)).save("/tmp/dondaro-roads-overlay.png")
print("Overlay: /tmp/dondaro-roads-overlay.png (أخضر صالح، أحمر مستبعد)")
