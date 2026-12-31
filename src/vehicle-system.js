// نظام المركبات: إعدادات سيارات الحراسة والدراجات الصغيرة جدًا،
// محاكاة حركة Delta Time بسرعة وتسارع وتباطؤ انعطاف ومنع تصادم،
// وتحويل إحداثيات الخريطة/الشاشة مع الزوم والتحريك.
// كل المسافات والسرعات بالبكسل الفعلي لصورة الخريطة 1152×2048.
//
// منع التصادم المتقاطع (مراجعة ChatGPT على PR #2):
// - اتجاهان متعاكسان على نفس الشارع: كل مركبة تنحرف يمينًا داخل
//   عرض الأسفلت الفعلي للمقطع حتى تتجاوز الأخرى بفجوة آمنة، ثم
//   تعود لخط المنتصف. لو المقطع أضيق من التجاوز، لا تدخل مركبة
//   مقطعًا مشغولًا بمركبة مقابلة أصلًا (أولوية لمن بداخله/الأقرب
//   لمدخله) بدل الدخول والوقوف وجهًا لوجه.
// - تقاطع/انعطاف: نقطة تعارض المسارين تُحسب هندسيًا، ومن دخل
//   منطقة التعارض أو وصلها أولًا يعبر، والآخر يبطئ ويقف قبلها
//   بمسافة تحفظ جسمه كاملًا خارج مسار العابر، ثم يستأنف.
import { dist, toPx, fromPx, pctWidthToPx } from "./road-centerline.js";

export const VEHICLE_CONFIG = {
  guardCars: 3,          // سيارات حراسة قليلة
  bikes: 4,              // دراجات تتجول
  // الأحجام بوحدة % من عرض الخريطة، صغيرة على مقاس المباني لكن
  // مقروءة على موبايل محمد: في لقطات v3.35 كانت السيارة 2.4×1.2
  // مستطيلًا داكنًا والدراجة 1.6×0.64 نقطة حمراء، فكُبّرت باعتدال
  // مع صور حقيقية من أعلى بنسبتها الأصلية بلا تمديد. عرض الشارع
  // النموذجي ~3% من العرض، وبصمة السيارة 1.3+هامش 0.5 تعدّي
  // أضيق مقطع مستخدم (2.13)، وعرضها يسمح لسيارتين متقابلتين
  // بالتجاوز بانحراف يمين داخل شارع بعرض 3% بلا جمود.
  // السرعة والتسارع بالبكسل/ثانية وبكسل/ثانية² على الصورة الفعلية:
  // سيارة ~37px/s ودراجة ~51px/s (نفس الإيقاع البصري السابق).
  car: { length: 2.5, width: 1.3, speed: 37, accel: 28 },
  bike: { length: 1.9, width: 0.86, speed: 51, accel: 42 },
  safetyMargin: 0.25,    // هامش أمان من حدود الأسفلت (% عرض)
  turnSlowFactor: 0.45,  // تباطؤ عند الانعطاف
  turnSlowDistPx: 35,    // بدء التباطؤ قبل الانعطاف بهذه المسافة (px)
  followGapPx: 4,        // فجوة أمان إضافية بين مركبتين متتاليتين (px)
  yieldLookaheadPx: 210, // مدى كشف نقطة تعارض تقاطع/انعطاف (px)
  headOnLookaheadPx: 175,// مدى كشف مركبة مقابلة للانحراف يمينًا (px)
  laneShiftRatePx: 24,   // سرعة الانحراف الجانبي للتجاوز (px/s)
  conflictGapPx: 3,      // فجوة وقوف قبل منطقة تعارض التقاطع (px)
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

// أقصى انحراف جانبي عن خط المنتصف يبقي بصمة المركبة كاملة داخل
// عرض أسفلت مقطع معلوم العرض (% من عرض الخريطة)؛ صفر لو مجهول.
function maxLaneOffsetPx(edgeWidth, vehicle) {
  if (!edgeWidth || !isFinite(edgeWidth)) return 0;
  return Math.max(0, pctWidthToPx(edgeWidth) / 2 -
    vehicleDimsPx(vehicle).widthPx / 2 - 0.5);
}

// هل يتسع مقطع بعرض معلوم لتجاوز مركبتين متقابلتين بفجوة آمنة؟
function passingFits(edgeWidth, a, b) {
  const sep = (vehicleDimsPx(a).widthPx + vehicleDimsPx(b).widthPx) / 2 + 2;
  return maxLaneOffsetPx(edgeWidth, a) + maxLaneOffsetPx(edgeWidth, b) >= sep;
}

// مفتاح هندسي لمقطع مسار (طرفاه بلا ترتيب) لمقارنة مقطعين.
function segKey(p, q) {
  const a = p[0].toFixed(3) + "," + p[1].toFixed(3);
  const b = q[0].toFixed(3) + "," + q[1].toFixed(3);
  return a < b ? a + "|" + b : b + "|" + a;
}

let nextVehicleId = 1; // أولوية حاسمة عند تساوي الوصول لنقطة التعارض

// محاكاة حركة على مسار: سرعة وتسارع وتباطؤ عند الانعطاف، Delta Time،
// المركز على خط المنتصف إلا انحراف تجاوز مؤقت داخل الأسفلت،
// والتقدم والسرعة والمسافات كلها بالبكسل الفعلي.
export class VehicleSim {
  constructor(route, vehicle, delay = 0) {
    this.id = nextVehicleId++;
    this.route = route; this.vehicle = vehicle;
    this.delay = Math.max(0, delay); // تأخير انطلاق صريح بالثواني
    this.seg = 0; this.segDist = 0; this.speed = 0; this.done = false;
    this.launched = false; // لم تنطلق بعد: تنتظر خلو نقطة البداية
    this.centerPos = route[0].point.slice(); // على خط المنتصف دائمًا
    this.offsetVec = [0, 0]; // انحراف تجاوز بالبكسل عن المنتصف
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
  // pos = نقطة خط المنتصف + انحراف التجاوز الحالي (بكسل).
  #updatePos() {
    const c = toPx(this.centerPos);
    this.pos = fromPx([c[0] + this.offsetVec[0], c[1] + this.offsetVec[1]]);
  }
  // نقاط المسار من بداية المقطع الحالي بالبكسل، مع مسافة موقعة من
  // المركز الحالي (سالبة لما خلفه داخل المقطع) حتى مدى الكشف.
  #pathAheadPx(lookaheadPx) {
    const pts = [];
    let d = -this.segDist;
    for (let i = this.seg; i < this.route.length; i++) {
      pts.push({ p: toPx(this.route[i].point), d: d });
      if (d > lookaheadPx) break;
      if (i < this.segLens.length) d += this.segLens[i];
    }
    return pts;
  }
  // أول نقطة تعارض بين مساري ومسار أخرى (تقاطع أو انعطاف عابر)،
  // بمسافتها الموقعة على كل مسار؛ المقاطع المتوازية/المتطابقة
  // ليست تعارض تقاطع (يعالجها التتبع والتجاوز المتقابل).
  #conflictWith(other) {
    const mine = this.#pathAheadPx(VEHICLE_CONFIG.yieldLookaheadPx);
    const theirs = other.#pathAheadPx(VEHICLE_CONFIG.yieldLookaheadPx);
    let best = null;
    for (let i = 1; i < mine.length; i++) {
      const a = mine[i - 1], b = mine[i];
      const abx = b.p[0] - a.p[0], aby = b.p[1] - a.p[1];
      const abLen = Math.hypot(abx, aby);
      if (!abLen) continue;
      for (let j = 1; j < theirs.length; j++) {
        const c = theirs[j - 1], e = theirs[j];
        const cex = e.p[0] - c.p[0], cey = e.p[1] - c.p[1];
        const ceLen = Math.hypot(cex, cey);
        if (!ceLen) continue;
        const denom = abx * cey - aby * cex;
        if (Math.abs(denom) < 1e-9) continue; // متوازيان
        const t = ((c.p[0] - a.p[0]) * cey - (c.p[1] - a.p[1]) * cex) / denom;
        const u = ((c.p[0] - a.p[0]) * aby - (c.p[1] - a.p[1]) * abx) / denom;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const dMe = a.d + t * abLen;
        const dOther = c.d + u * ceLen;
        // تعارض عبرته إحدانا بالكامل لا يحجب تعارضًا لاحقًا صالحًا
        if (dMe < -45 || dOther < -45) continue;
        if (!best || dMe < best.dMe) best = { dMe: dMe, dOther: dOther };
      }
    }
    return best;
  }
  step(dt, others = []) {
    if (this.done) return this.pos;
    if (this.delay > 0) { // واقفة قبل الانطلاق: لا حركة ولا سرعة سالبة
      this.delay = Math.max(0, this.delay - dt);
      this.speed = 0;
      if (this.delay > 0) return this.pos;
      // انتهى التأخير الآن: فحص خلو نقطة البداية في نفس الخطوة
    }
    const v = this.vehicle;
    const dims = vehicleDimsPx(v);
    if (!this.launched) {
      // لا انطلاق فوق مركبة لسه عند نقطة البداية (دورية/مهمة
      // انطلقت قبلي من نفس النقطة): أنتظر مخفية حتى تبتعد بفجوة
      // آمنة. الأولوية للأقدم حتى لا تنتظر مركبتان بعضهما للأبد.
      const me0 = toPx(this.pos);
      for (const o of others) {
        if (o === this || o.done || o.delay > 0) continue;
        if (!o.launched && o.id > this.id) continue;
        const op = toPx(o.pos);
        const oDims = vehicleDimsPx(o.vehicle);
        const minGap = (dims.lengthPx + oDims.lengthPx) / 2 +
          VEHICLE_CONFIG.followGapPx;
        if (Math.hypot(op[0] - me0[0], op[1] - me0[1]) < minGap) {
          this.delay = dt; // أبقى مخفية وأعيد الفحص الإطار الجاي
          this.speed = 0;
          return this.pos;
        }
      }
      this.launched = true;
    }
    const segLen = this.segLens[this.seg];
    const remaining = segLen - this.segDist;
    const isLast = this.seg === this.route.length - 2;
    // سرعة مستهدفة: تباطؤ قبل الانعطاف/النهاية
    let target = v.speed;
    if (!isLast && remaining < VEHICLE_CONFIG.turnSlowDistPx)
      target = v.speed * VEHICLE_CONFIG.turnSlowFactor;
    if (isLast) target = Math.min(v.speed, Math.sqrt(2 * v.accel * Math.max(remaining, 0)) + 0.5);
    const me = toPx(this.pos);
    const meCenter = toPx(this.centerPos);
    const ux = Math.cos(this.heading), uy = Math.sin(this.heading);
    const rx = -uy, ry = ux; // يمين اتجاه الحركة في فضاء البكسل
    let maxMove = Infinity;
    let desiredOffset = 0; // انحراف يمين مطلوب لتجاوز متقابل
    const myEdgeWidth = this.edge ? this.edge.width : null;
    const myMaxOffset = maxLaneOffsetPx(myEdgeWidth, v);
    for (const o of others) {
      if (o === this || o.done) continue;
      const op = toPx(o.pos);
      const oDims = vehicleDimsPx(o.vehicle);
      const ahead = (op[0] - me[0]) * ux + (op[1] - me[1]) * uy;
      const lateral = Math.abs((op[0] - me[0]) * rx + (op[1] - me[1]) * ry);
      const dot = ux * Math.cos(o.heading) + uy * Math.sin(o.heading);
      const minGap = (dims.lengthPx + oDims.lengthPx) / 2 + VEHICLE_CONFIG.followGapPx;
      // ── متقابلان على نفس الشارع: انحراف يمين للتجاوز ──
      const oc = toPx(o.centerPos);
      const aheadCenter = (oc[0] - meCenter[0]) * ux + (oc[1] - meCenter[1]) * uy;
      const lateralCenter = Math.abs((oc[0] - meCenter[0]) * rx +
                                     (oc[1] - meCenter[1]) * ry);
      const headOn = dot < -0.7 &&
        lateralCenter < (dims.widthPx + oDims.widthPx) / 2 + 6 &&
        aheadCenter < VEHICLE_CONFIG.headOnLookaheadPx &&
        aheadCenter > -minGap;
      if (headOn && passingFits(myEdgeWidth, v, o.vehicle)) {
        // كل واحدة تنحرف نصف الفصل المطلوب، ومن يحدّها عرض
        // الأسفلت تعوّضها الأخرى بباقي الفصل؛ المتأخرة انطلاقًا
        // لا تنحرف، فأنحرف أنا الفصل كله بحد عرض الأسفلت.
        const sep = (dims.widthPx + oDims.widthPx) / 2 + VEHICLE_CONFIG.followGapPx;
        const otherMax = maxLaneOffsetPx(myEdgeWidth, o.vehicle);
        const mine = o.delay > 0 ? sep - lateral
          : Math.max(sep / 2, sep - otherMax);
        desiredOffset = Math.max(desiredOffset, Math.min(myMaxOffset, mine));
      }
      // ── مقطع ضيق لا يتسع للتجاوز: لا دخول على مقابلة بداخله ──
      // الاتجاه يُقارن بترتيب طرفي المقطع لا باتجاه الحركة الحالي،
      // لأن القادمة لمدخله قد تكون عمودية على من بداخله.
      if (!isLast) {
        const nextA = this.route[this.seg + 1].point;
        const nextB = this.route[this.seg + 2].point;
        const nextEdge = this.route[this.seg + 2].edge;
        const nextWidth = nextEdge ? nextEdge.width : null;
        if (nextWidth && !passingFits(nextWidth, v, o.vehicle)) {
          const nextKey = segKey(nextA, nextB);
          const oSeg = Math.min(o.seg, o.route.length - 2);
          const oKey = segKey(o.route[oSeg].point, o.route[oSeg + 1].point);
          // مقابلة الاتجاه على المقطع نفسه: طرفاها بترتيب معكوس
          const samePoint = (p, q) =>
            Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9;
          let yieldEntry = false;
          if (oKey === nextKey &&
              samePoint(o.route[oSeg].point, nextB)) yieldEntry = true;
          else if (oSeg + 2 < o.route.length &&
                   segKey(o.route[oSeg + 1].point, o.route[oSeg + 2].point) === nextKey &&
                   samePoint(o.route[oSeg + 1].point, nextB)) {
            // كلانا على وشك دخوله من طرفيه: الأقرب لمدخله يعبر
            const oRemaining = o.segLens[oSeg] - o.segDist;
            yieldEntry = oRemaining < remaining - 6 ||
              (Math.abs(oRemaining - remaining) <= 6 && o.id < this.id);
          }
          if (yieldEntry) {
            // أقف قبل مدخل المقطع بمسافة منطقة تعارض كاملة، حتى
            // لا أكون واقفة في مسار خروجها لو انعطفت نحوي عند العقدة
            const oOffset = Math.hypot(o.offsetVec[0], o.offsetVec[1]);
            const stopDist = remaining - dims.lengthPx / 2 -
              oDims.widthPx / 2 - VEHICLE_CONFIG.conflictGapPx - oOffset -
              dims.lengthPx;
            maxMove = Math.min(maxMove, Math.max(0, stopDist));
            target = Math.min(target,
              Math.sqrt(2 * v.accel * Math.max(0, stopDist)));
          }
        }
      }
      // ── تعارض تقاطع/انعطاف: أولوية لمن دخل أو وصل أولًا ──
      // بلا بوابة اتجاه: المنعطف أمام قادم مستقيم اتجاهاهما
      // متعاكسان الآن، لكن مقطع انعطافه يعبر مسار القادم، ولازم
      // ينتظر قبل نقطة الانعطاف. المقاطع المتوازية/المتطابقة
      // يستبعدها حساب التقاطع نفسه.
      {
        const conflict = this.#conflictWith(o);
        if (conflict) {
          // المنطقة تشمل إزاحة تجاوز كل مركبة: جسمها المنحرف
          // يمينًا قد يقص ركن العابرة رغم وقوف مركزها خارج المنطقة
          const myOffset = Math.hypot(this.offsetVec[0], this.offsetVec[1]);
          const oOffset = Math.hypot(o.offsetVec[0], o.offsetVec[1]);
          const myZone = dims.lengthPx / 2 + oDims.widthPx / 2 +
            VEHICLE_CONFIG.conflictGapPx + oOffset;
          const oZone = oDims.lengthPx / 2 + dims.widthPx / 2 +
            VEHICLE_CONFIG.conflictGapPx + myOffset;
          const dMe = conflict.dMe, dOther = conflict.dOther;
          if (dMe > -myZone && dOther > -oZone &&
              dMe < VEHICLE_CONFIG.yieldLookaheadPx) {
            // من دخل منطقة التعارض أولًا حجزها: الأخرى تنتظر
            // خارجها حتى لو كانت أسرع وصولًا لمركزها.
            const meInZone = dMe < myZone;
            const oInZone = dOther < oZone;
            let yieldNow;
            if (meInZone && !oInZone) yieldNow = false;
            else if (oInZone && !meInZone) yieldNow = true;
            else if (meInZone && oInZone) yieldNow = false; // أكمل العبور
            else {
              const meArrival = dMe - myZone, oArrival = dOther - oZone;
              yieldNow = oArrival < meArrival - 6 ||
                (Math.abs(oArrival - meArrival) <= 6 && o.id < this.id);
            }
            if (yieldNow) {
              // أقف أبعد بطول مركبة: لو انعطفت العابرة نحوي بعد
              // نقطة التعارض، يلحق انحراف التجاوز يتكوّن قبل لقائنا
              const stopDist = dMe - myZone - dims.lengthPx;
              maxMove = Math.min(maxMove, Math.max(0, stopDist));
              target = Math.min(target,
                Math.sqrt(2 * v.accel * Math.max(0, stopDist)));
            }
          }
        }
      }
      // ── تتبع ومنع صدم من الخلف/الأمام في نفس الممر ──
      if (ahead <= 0) continue;
      if (lateral > (dims.widthPx + oDims.widthPx) / 2 + 2) continue;
      if (ahead < minGap + dims.lengthPx * 1.2) target = Math.min(target, Math.max(0, o.speed));
      maxMove = Math.min(maxMove, Math.max(0, ahead - minGap));
    }
    // انحراف التجاوز يتحرك بسلاسة حتى لو واقفة، وبحد عرض المقطع
    // الحالي حتى لا تخرج البصمة عن الأسفلت عند الانعطاف لمقطع أضيق.
    const targetVec = [rx * desiredOffset, ry * desiredOffset];
    const dvx = targetVec[0] - this.offsetVec[0];
    const dvy = targetVec[1] - this.offsetVec[1];
    const dvLen = Math.hypot(dvx, dvy);
    const shift = VEHICLE_CONFIG.laneShiftRatePx * dt;
    if (dvLen > 0) {
      const k = Math.min(1, shift / dvLen);
      this.offsetVec = [this.offsetVec[0] + dvx * k,
                        this.offsetVec[1] + dvy * k];
    }
    const offLen = Math.hypot(this.offsetVec[0], this.offsetVec[1]);
    if (offLen > myMaxOffset && offLen > 0) {
      const k = myMaxOffset / offLen;
      this.offsetVec = [this.offsetVec[0] * k, this.offsetVec[1] * k];
    }
    this.speed += Math.max(-v.accel * dt, Math.min(v.accel * dt, target - this.speed));
    let move = Math.min(this.speed * dt, maxMove);
    if (move <= 0) {
      this.speed = Math.min(this.speed, 0);
      this.#updatePos(); // الانحراف الجانبي وحده قد يحل الوقوف المتقابل
      return this.pos;
    }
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
          this.centerPos = this.route[this.route.length - 1].point.slice();
          break;
        }
      }
      const p = this.route[this.seg].point, q = this.route[this.seg + 1].point;
      const L = this.segLens[this.seg], t = L ? this.segDist / L : 0;
      this.centerPos = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      // الدوران يطابق اتجاه المقطع الحالي بالضبط: لا تأخر زاوي
      // يجعل جسم المركبة مائلًا عن الأسفلت أثناء الانعطاف.
      this.heading = this.#segHeading(this.seg);
    }
    this.#updatePos();
    return this.pos;
  }
}
