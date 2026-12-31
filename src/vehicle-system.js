// نظام المركبات: إعدادات سيارات الحراسة والدراجات الصغيرة جدًا،
// محاكاة حركة Delta Time بسرعة وتسارع وتباطؤ انعطاف ومنع تصادم،
// وتحويل إحداثيات الخريطة/الشاشة مع الزوم والتحريك.
// كل المسافات والسرعات بالبكسل الفعلي لصورة الخريطة 1152×2048.
import { dist, toPx, pctWidthToPx } from "./road-centerline.js";

export const VEHICLE_CONFIG = {
  guardCars: 3,          // سيارات حراسة قليلة
  bikes: 4,              // دراجات تتجول
  // الأحجام بوحدة % من عرض الخريطة، صغيرة جدًا على مقاس المباني:
  // عرض الشارع النموذجي ~3% من العرض، فالسيارة 1.2% والدراجة 0.64%
  // (نفس نسبة رسم SVG، وبصمتها الكاملة تعدّي أضيق انعطافات الشبكة).
  // السرعة والتسارع بالبكسل/ثانية وبكسل/ثانية² على الصورة الفعلية:
  // سيارة ~37px/s ودراجة ~51px/s (نفس الإيقاع البصري السابق).
  car: { length: 2.4, width: 1.2, speed: 37, accel: 28 },
  bike: { length: 1.6, width: 0.64, speed: 51, accel: 42 },
  safetyMargin: 0.25,    // هامش أمان من حدود الأسفلت (% عرض)
  turnSlowFactor: 0.45,  // تباطؤ عند الانعطاف
  turnSlowDistPx: 35,    // بدء التباطؤ قبل الانعطاف بهذه المسافة (px)
  followGapPx: 4,        // فجوة أمان إضافية بين مركبتين متتاليتين (px)
};

// أبعاد المركبة بالبكسل الفعلي.
export function vehicleDimsPx(vehicle) {
  return {
    lengthPx: pctWidthToPx(vehicle.length),
    widthPx: pctWidthToPx(vehicle.width),
  };
}

// تحويل إحداثيات الخريطة % إلى شاشة مع الزوم والتحريك (نفس نظام الواجهة).
export function mapToScreen(p, view) {
  return [view.tx + (p[0] / 100) * view.w * view.scale,
          view.ty + (p[1] / 100) * view.h * view.scale];
}
export function screenToMap(p, view) {
  return [((p[0] - view.tx) / (view.w * view.scale)) * 100,
          ((p[1] - view.ty) / (view.h * view.scale)) * 100];
}

// محاكاة حركة على مسار: سرعة وتسارع وتباطؤ عند الانعطاف، Delta Time،
// المركز دائمًا على خط المنتصف لأن المسار نفسه خطوط منتصف،
// والتقدم والسرعة والمسافات كلها بالبكسل الفعلي.
export class VehicleSim {
  constructor(route, vehicle, delay = 0) {
    this.route = route; this.vehicle = vehicle;
    this.delay = Math.max(0, delay); // تأخير انطلاق صريح بالثواني
    this.seg = 0; this.segDist = 0; this.speed = 0; this.done = false;
    this.pos = route[0].point.slice();
    this.heading = this.#segHeading(0);
    this.segLens = [];
    for (let i = 1; i < route.length; i++)
      this.segLens.push(dist(route[i - 1].point, route[i].point));
    this.routeLengthPx = this.segLens.reduce((a, b) => a + b, 0);
  }
  // اتجاه المقطع في فضاء البكسل (محور y أطول: 20.48px لكل 1%).
  #segHeading(i) {
    const a = toPx(this.route[i].point);
    const b = toPx(this.route[Math.min(i + 1, this.route.length - 1)].point);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  get edge() { return this.route[Math.min(this.seg + 1, this.route.length - 1)].edge; }
  // التقدم الكلي على المسار بالبكسل من نقطة البداية.
  progressPx() {
    let p = this.segDist;
    for (let i = 0; i < this.seg && i < this.segLens.length; i++) p += this.segLens[i];
    return p;
  }
  step(dt, others = []) {
    if (this.done) return this.pos;
    if (this.delay > 0) { // واقفة قبل الانطلاق: لا حركة ولا سرعة سالبة
      this.delay = Math.max(0, this.delay - dt);
      this.speed = 0;
      return this.pos;
    }
    const v = this.vehicle;
    const dims = vehicleDimsPx(v);
    const segLen = this.segLens[this.seg];
    const remaining = segLen - this.segDist;
    const isLast = this.seg === this.route.length - 2;
    // سرعة مستهدفة: تباطؤ قبل الانعطاف/النهاية
    let target = v.speed;
    if (!isLast && remaining < VEHICLE_CONFIG.turnSlowDistPx)
      target = v.speed * VEHICLE_CONFIG.turnSlowFactor;
    if (isLast) target = Math.min(v.speed, Math.sqrt(2 * v.accel * Math.max(remaining, 0)) + 0.5);
    // منع التصادم بموقع وتقدم حقيقيين: مركبة أمامي في نفس الممر
    // (إزاحة جانبية بالبكسل أصغر من مجموع نصفي العرضين) تفرض سقفًا
    // للسرعة وحدًا أقصى للتقدم يحفظ فجوة = نصفا الطولين + أمان.
    const me = toPx(this.pos);
    const ux = Math.cos(this.heading), uy = Math.sin(this.heading);
    let maxMove = Infinity;
    for (const o of others) {
      if (o === this || o.done) continue;
      const op = toPx(o.pos);
      const ahead = (op[0] - me[0]) * ux + (op[1] - me[1]) * uy;
      const lateral = Math.abs((op[0] - me[0]) * -uy + (op[1] - me[1]) * ux);
      const oDims = vehicleDimsPx(o.vehicle);
      if (ahead <= 0) continue;
      if (lateral > (dims.widthPx + oDims.widthPx) / 2 + 2) continue;
      const minGap = (dims.lengthPx + oDims.lengthPx) / 2 + VEHICLE_CONFIG.followGapPx;
      if (ahead < minGap + dims.lengthPx * 1.2) target = Math.min(target, Math.max(0, o.speed));
      maxMove = Math.min(maxMove, Math.max(0, ahead - minGap));
    }
    this.speed += Math.max(-v.accel * dt, Math.min(v.accel * dt, target - this.speed));
    let move = Math.min(this.speed * dt, maxMove);
    if (move <= 0) { this.speed = Math.min(this.speed, 0); return this.pos; }
    while (move > 0 && !this.done) {
      const left = this.segLens[this.seg] - this.segDist;
      if (move < left) {
        this.segDist += move; move = 0;
      } else {
        move -= left;
        this.seg++;
        this.segDist = 0;
        if (this.seg >= this.route.length - 1) {
          this.done = true;
          this.pos = this.route[this.route.length - 1].point.slice();
          break;
        }
      }
      const p = this.route[this.seg].point, q = this.route[this.seg + 1].point;
      const L = this.segLens[this.seg], t = L ? this.segDist / L : 0;
      this.pos = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      // الدوران يطابق اتجاه المقطع الحالي بالضبط: لا تأخر زاوي
      // يجعل جسم المركبة مائلًا عن الأسفلت أثناء الانعطاف.
      this.heading = this.#segHeading(this.seg);
    }
    return this.pos;
  }
}
