// مقياس بشري موحد لخريطة DONDARO.
// المرجع: عرض خريطة 1152px -> شخص 12x24px (1.042% x 2.083%).
// كل أبعاد الأشخاص على الخريطة تمر من هنا، ولا مقياس منفصل في أي نظام رسم.
export const HUMAN_SCALE = Object.freeze({
  referenceMapWidth: 1152,
  referenceHeight: 24,
  referenceWidth: 12,
  heightRatio: 24 / 1152,
  widthRatio: 12 / 1152
});

// أسماء توافقية للكود والاختبارات السابقة، مشتقة من الثابت الموحد فقط.
export const HUMAN_REFERENCE_MAP_WIDTH = HUMAN_SCALE.referenceMapWidth;
export const HUMAN_HEIGHT_RATIO = HUMAN_SCALE.heightRatio;
export const HUMAN_WIDTH_RATIO = HUMAN_SCALE.widthRatio;
export const HUMAN_MIN_VARIANT = 0.85;
export const HUMAN_MAX_VARIANT = 1.15;

const humanDimensionsCache = new Map();

export function clampHumanVariant(variant) {
  const v = Number.isFinite(variant) ? variant : 1;
  if (v < HUMAN_MIN_VARIANT) return HUMAN_MIN_VARIANT;
  if (v > HUMAN_MAX_VARIANT) return HUMAN_MAX_VARIANT;
  return v;
}

// displayedMapWidth هو عرض الخريطة المعروض فعليًا بالبكسل
// (mapWorldW * mapScale). لا حد أعلى أو أدنى بالبكسل على الحجم:
// الشخص يكبر ويصغر بنفس نسبة الزوم تمامًا كالمباني والمركبات.
// variant اختياري لاختلاف طبيعي ثابت لكل شخصية بين 85% و115%.
export function getHumanDimensions(displayedMapWidth, variant) {
  const mapWidth = Number.isFinite(displayedMapWidth) && displayedMapWidth > 0
    ? displayedMapWidth : 0;
  const scale = clampHumanVariant(variant === undefined ? 1 : variant);
  const key = mapWidth + "|" + scale;
  let dims = humanDimensionsCache.get(key);
  if (!dims) {
    dims = Object.freeze({
      width: mapWidth * HUMAN_SCALE.widthRatio * scale,
      height: mapWidth * HUMAN_SCALE.heightRatio * scale,
      variant: scale,
      mapWidth: mapWidth,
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
