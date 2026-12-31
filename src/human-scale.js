// مقياس بشري موحد لخريطة DONDARO.
// المرجع: عرض خريطة 1152px -> شخص 24x12px (2.083% x 1.042%).
// كل أبعاد الأشخاص على الخريطة تمر من هنا، ولا مقياس منفصل في أي نظام رسم.
export const HUMAN_REFERENCE_MAP_WIDTH = 1152;
export const HUMAN_HEIGHT_RATIO = 24 / HUMAN_REFERENCE_MAP_WIDTH; // 0.0208333...
export const HUMAN_WIDTH_RATIO = 12 / HUMAN_REFERENCE_MAP_WIDTH; // 0.0104166...
export const HUMAN_MIN_VARIANT = 0.85;
export const HUMAN_MAX_VARIANT = 1.15;

const humanDimensionsCache = new Map();

export function clampHumanVariant(variant) {
  const v = Number.isFinite(variant) ? variant : 1;
  return Math.min(HUMAN_MAX_VARIANT, Math.max(HUMAN_MIN_VARIANT, v));
}

// mapWidth هنا هو عرض الخريطة المعروض فعليًا بالبكسل (worldWidth * zoom)،
// أو عرضها المرجعي عند حساب أبعاد العالم. النتيجة تتدرج خطيًا مع الزوم
// بلا أي سقف ثابت بالبكسل، فلا ينكسر التناسب عند أعلى زوم.
export function getHumanDimensions(mapWidth, variant) {
  const width = Number.isFinite(mapWidth) && mapWidth > 0 ? mapWidth : 0;
  const scale = clampHumanVariant(variant === undefined ? 1 : variant);
  const key = width + "|" + scale;
  let dims = humanDimensionsCache.get(key);
  if (!dims) {
    const height = width * HUMAN_HEIGHT_RATIO * scale;
    dims = Object.freeze({
      width: height * 0.5,
      height: height,
      variant: scale,
      mapWidth: width,
    });
    // كاش محدود: عرض الخريطة يتغير مع الزوم باستمرار، فلا نمو بلا حد.
    if (humanDimensionsCache.size > 64) humanDimensionsCache.clear();
    humanDimensionsCache.set(key, dims);
  }
  return dims;
}

// أبعاد الشخص على الشاشة من تحويل الكاميرا الحالي نفسه:
// worldWidth هو عرض عالم الخريطة قبل الزوم، وzoom هو mapScale الحالي.
export function getHumanScreenDimensions(worldWidth, zoom, variant) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return getHumanDimensions(worldWidth * z, variant);
}

// تحويل نقطة عالم (نسب مئوية من الخريطة) إلى شاشة بنفس معادلة الخريطة:
// screenX = tx + (x/100 * worldW) * zoom. السحب يزيح الموضع فقط ولا
// يغير الأبعاد، والزوم يغير الموضع والأبعاد بنفس النسبة.
export function humanWorldToScreen(point, view) {
  return [
    view.tx + (point[0] / 100) * view.worldW * view.zoom,
    view.ty + (point[1] / 100) * view.worldH * view.zoom,
  ];
}
