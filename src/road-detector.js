// كشف الأسفلت من صورة الخريطة: RGB -> HSV، درجة أسفلت، Binary Mask.
// يعمل على ImageData من Canvas في المتصفح، وعلى بيانات خام في Node
// (الاختبارات)، ونفس منطق tools/extract-roads.py الذي استخرج الشبكة
// الفعلية من assets/v333/map-v333.webp إلى src/road-network.json.

export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max];
}

// الأسفلت الليلي في الخريطة: داكن/متوسط ومنخفض التشبع، بينما المباني
// ذهبية دافئة والخضرة مشبعة والمياه زرقاء مشبعة.
export function asphaltScore(r, g, b) {
  const [, s, v] = rgbToHsv(r, g, b);
  if (v > 0.55 || v < 0.04 || s > 0.38) return 0;
  return (1 - s) * (1 - Math.abs(v - 0.28));
}

// Binary Mask من ImageData (Canvas) أو {data,width,height} خام.
export function binaryRoadMask(imageData, threshold = 0.35) {
  const { data, width, height } = imageData;
  const mask = new Uint8Array(width * height);
  let roadPixels = 0;
  for (let i = 0; i < width * height; i++) {
    const score = asphaltScore(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (score >= threshold) { mask[i] = 1; roadPixels++; }
  }
  return { mask, width, height, roadPixels,
           coverage: roadPixels / (width * height) };
}

// قراءة صورة خريطة عبر Canvas في المتصفح وإرجاع الـBinary Mask.
export function detectRoadsFromImage(img, threshold = 0.35) {
  if (typeof document === "undefined")
    throw new Error("detectRoadsFromImage يحتاج Canvas في المتصفح");
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return binaryRoadMask(
    ctx.getImageData(0, 0, canvas.width, canvas.height), threshold);
}
