// نظام المركبات: إعدادات سيارات الحراسة والدراجات الصغيرة جدًا،
// محاكاة حركة Delta Time بسرعة وتسارع وتباطؤ انعطاف ومنع تصادم،
// وتحويل إحداثيات الخريطة/الشاشة مع الزوم والتحريك.
import { dist } from "./road-centerline.js";

export const VEHICLE_CONFIG = {
  guardCars: 3,          // سيارات حراسة قليلة
  bikes: 4,              // دراجات تتجول
  // الأحجام بوحدة % من عرض الخريطة، صغيرة جدًا على مقاس المباني:
  // عرض الشارع النموذجي ~3% من العرض، فالسيارة 1.5% والدراجة 0.7%.
  car: { length: 2.6, width: 1.5, speed: 3.2, accel: 2.4 },
  bike: { length: 1.6, width: 0.7, speed: 4.4, accel: 3.6 },
  safetyMargin: 0.25,    // هامش أمان من حدود الأسفلت (% عرض)
  turnSlowFactor: 0.45,  // تباطؤ عند الانعطاف
};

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
// المركز دائمًا على خط المنتصف لأن المسار نفسه خطوط منتصف.
export class VehicleSim {
  constructor(route, vehicle) {
    this.route = route; this.vehicle = vehicle;
    this.seg = 0; this.segDist = 0; this.speed = 0; this.done = false;
    this.pos = route[0].point.slice();
    this.heading = this.#segHeading(0);
  }
  #segHeading(i) {
    const a = this.route[i].point, b = this.route[Math.min(i + 1, this.route.length - 1)].point;
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  get edge() { return this.route[Math.min(this.seg + 1, this.route.length - 1)].edge; }
  step(dt, others = []) {
    if (this.done) return this.pos;
    const v = this.vehicle;
    const a = this.route[this.seg].point, b = this.route[this.seg + 1].point;
    const segLen = dist(a, b);
    const remaining = segLen - this.segDist;
    const isLast = this.seg === this.route.length - 2;
    // سرعة مستهدفة: تباطؤ قبل الانعطاف/النهاية
    let target = v.speed;
    if (!isLast && remaining < 3) target = v.speed * VEHICLE_CONFIG.turnSlowFactor;
    if (isLast) target = Math.min(v.speed, Math.sqrt(2 * v.accel * Math.max(remaining, 0)) + 0.05);
    // منع التصادم: توقف خلف مركبة قريبة في نفس الاتجاه
    for (const o of others) {
      if (o === this || o.done) continue;
      const d = dist(this.pos, o.pos);
      const ahead = (o.pos[0] - this.pos[0]) * Math.cos(this.heading) +
                    (o.pos[1] - this.pos[1]) * Math.sin(this.heading);
      if (d < v.length * 1.6 && ahead > 0) target = 0;
    }
    this.speed += Math.max(-v.accel * dt, Math.min(v.accel * dt, target - this.speed));
    let move = this.speed * dt;
    while (move > 0 && !this.done) {
      const left = segLen - this.segDist;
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
      const L = dist(p, q), t = L ? this.segDist / L : 0;
      this.pos = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      // دوران سلس نحو اتجاه المقطع
      const want = this.#segHeading(this.seg);
      let diff = want - this.heading;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      this.heading += diff * Math.min(1, dt * 6);
    }
    return this.pos;
  }
}

