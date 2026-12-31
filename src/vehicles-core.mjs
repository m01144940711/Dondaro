// مجمّع نظام حركة مركبات DONDARO من وحداته المستقلة:
// road-detector (Canvas/RGB/HSV/Binary Mask) + road-centerline
// (Skeletonization وشبكة خطوط المنتصف) + road-pathfinder (A* وتحقق)
// + vehicle-system (محاكاة الحركة). الشبكة الفعلية مستخرجة من صورة
// الخريطة بـtools/extract-roads.py إلى src/road-network.json.
export * from "./road-detector.js";
export * from "./road-centerline.js";
export * from "./road-pathfinder.js";
export * from "./vehicle-system.js";
import { isRoad as isRoadNet, roadMaskAt } from "./road-centerline.js";
import { validatePath as validatePathNet, getRoadPath as getRoadPathNet }
  from "./road-pathfinder.js";
import { VEHICLE_CONFIG } from "./vehicle-system.js";

// واجهة RoadSystem كما طلبها ChatGPT: isRoad / validatePath / getRoadPath
export function createRoadSystem(net) {
  return {
    roadMask: (x, y) => roadMaskAt(net, x, y),
    isRoad: (x, y) => isRoadNet(net, x, y),
    validatePath: (path, vehicle = VEHICLE_CONFIG.bike) =>
      validatePathNet(net, path, vehicle),
    getRoadPath: (from, to, vehicle = VEHICLE_CONFIG.bike) =>
      getRoadPathNet(net, from, to, vehicle),
  };
}
