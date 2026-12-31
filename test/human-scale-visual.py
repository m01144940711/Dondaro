#!/usr/bin/env python3
"""إثبات بصري لمقياس الأشخاص: قبل/بعد، بجوار مبنى وسيارة ودراجة،
و3 شاشات هاتف بمستويات زوم. الأبعاد محسوبة من نفس صيغة
src/human-scale.js: ارتفاع الشخص = عرض الخريطة المعروض * 24/1152.
الشخص في الصور ظل مقاس دقيق؛ النموذج الفعلي في اللعبة GLB ثلاثي الأبعاد.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = Path.home() / "workspace/your_files/dondaro/human-scale-model"
OUT.mkdir(parents=True, exist_ok=True)
MAP = Image.open(ROOT / "assets/v333/map-v333.webp").convert("RGB")  # 1152x2048
CAR = Image.open(ROOT / "assets/guard-car.webp").convert("RGBA")
BIKE = Image.open(ROOT / "assets/bike-rider.webp").convert("RGBA")


def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def person(draw, cx, feet_y, height, color=(20, 20, 28)):
    """ظل شخص بارتفاع دقيق، ارتكاز Bottom Center عند القدمين."""
    w = height * 0.5
    head_r = height * 0.11
    draw.ellipse([cx - w * 0.55, feet_y - height * 0.045,
                  cx + w * 0.55, feet_y + height * 0.045],
                 fill=(0, 0, 0, 110))  # ظل عند القدمين
    draw.ellipse([cx - head_r, feet_y - height,
                  cx + head_r, feet_y - height + head_r * 2],
                 fill=(242, 199, 155), outline=color)
    body = [cx - w / 2, feet_y - height * 0.78,
            cx + w / 2, feet_y - height * 0.42]
    if w >= 8:
        draw.rounded_rectangle(body, radius=w * 0.25, fill=color)
    else:
        draw.rectangle(body, fill=color)
    lw = max(1.5, w * 0.22)
    draw.line([cx - w * 0.18, feet_y - height * 0.42,
               cx - w * 0.30, feet_y], fill=color, width=int(lw))
    draw.line([cx + w * 0.18, feet_y - height * 0.42,
               cx + w * 0.30, feet_y], fill=color, width=int(lw))


def label(draw, xy, text, size=22):
    x, y = xy
    f = font(size)
    box = draw.textbbox((x, y), text, font=f)
    draw.rounded_rectangle([box[0] - 8, box[1] - 5, box[2] + 8, box[3] + 5],
                           radius=8, fill=(10, 9, 6), outline=(245, 185, 33), width=2)
    draw.text((x, y), text, font=f, fill=(255, 246, 221))


# ── قبل/بعد + بجوار مبنى وسيارة ودراجة (قصاصة قصر/بنك، تكبير 2x) ──
crop = MAP.crop((300, 480, 850, 1080)).resize((1100, 1200), Image.LANCZOS)
img = crop.copy()
d = ImageDraw.Draw(img, "RGBA")
S = 2.0  # تكبير العرض فقط؛ كل الأبعاد مضروبة فيه بنفس النسبة
# سيارة 2.5% ودراجة 1.9% من عرض الخريطة 1152
car_w, car_h = 1152 * 0.025 * S, 1152 * 0.013 * S
bike_w, bike_h = 1152 * 0.019 * S, 1152 * 0.0086 * S
img.paste(CAR.resize((int(car_w), int(car_h))), (700, 900), CAR.resize((int(car_w), int(car_h))))
img.paste(BIKE.resize((int(bike_w), int(bike_h))), (820, 905), BIKE.resize((int(bike_w), int(bike_h))))
d = ImageDraw.Draw(img, "RGBA")
person(d, 640, 930, 17.4 * S, (90, 90, 100))   # قبل: 1.51% من العرض
person(d, 700 - 40, 930, 24 * S)               # بعد: 2.083% من العرض
label(d, (520, 820), "before 17.4px")
label(d, (600, 770), "after 24px")
label(d, (690, 950), "car 28.8x15")
label(d, (800, 950), "bike 21.9x9.9")
label(d, (30, 30), "person 24x12 on 1152 map = 2.083% x 1.042%", 24)
img.save(OUT / "before-after-building-car-bike.png")

# ── 3 شاشات × زوم أدنى/افتراضي/أقصى ──
# كل خلية: قصاصة خريطة بمقدار الزوم نفسه، والشخص بارتفاعه الحقيقي
# نسبةً لعرض الشاشة (خلية 380px تمثل عرض الشاشة كاملًا).
screens = [(320, 568, "small"), (390, 844, "medium"), (430, 932, "large")]
W, H = 1260, 980
img = Image.new("RGB", (W, H), (10, 9, 6))
rows = []
for i, (sw, sh, name) in enumerate(screens):
    world_w = max(sw, sh * 1152 / 2048)
    min_scale = sw / world_w * 0.995
    for j, (zname, zoom) in enumerate(
            [("min", min_scale), ("default", min_scale * 2.25), ("max", 4.5)]):
        person_h = world_w * zoom * 24 / 1152
        rows.append((name, sw, sh, zname, zoom, person_h))
        x0, y0 = 30 + j * 410, 30 + i * 315
        # عرض الخريطة المرئي على الشاشة = sw/zoom من عالم world_w،
        # أي كسر sw/(world_w*zoom) من عرض الصورة الكاملة
        frac = min(1.0, sw / (world_w * zoom))
        cw, ch = int(1152 * frac), int(1152 * frac * 270 / 380)
        cx, cy = 576, 1024
        thumb = MAP.crop((cx - cw // 2, cy - ch // 2,
                          cx + cw // 2, cy + ch // 2)).resize((380, 270), Image.LANCZOS)
        img.paste(thumb, (x0, y0))
        d = ImageDraw.Draw(img, "RGBA")
        drawn = person_h * 380 / sw
        person(d, x0 + 120, y0 + 175, drawn)
        person(d, x0 + 190, y0 + 175, drawn * 0.9, (107, 18, 32))
        person(d, x0 + 260, y0 + 175, drawn * 1.1, (42, 58, 95))
        label(d, (x0 + 8, y0 + 238),
              f"{name} {sw}x{sh} {zname}: {person_h:.1f}px", 19)
img.save(OUT / "screens-zoom.png")

print("scale table (person height px on screen):")
for name, sw, sh, zname, zoom, ph in rows:
    print(f"  {name} {sw}x{sh} {zname}: zoom={zoom:.2f} person={ph:.2f}px")
assert abs(1152 * 24 / 1152 - 24) < 1e-9
print("images:", OUT / "before-after-building-car-bike.png",
      OUT / "screens-zoom.png")
