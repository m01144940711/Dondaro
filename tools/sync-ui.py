#!/usr/bin/env python3
"""مزامنة نواة المركبات وبيانات الطرق داخل src/ui.html ثم تضمين
الواجهة كاملة داخل src/worker.js (نفس بنية المشروع الحالية).
المصدر الوحيد للحقيقة: src/vehicles-core.mjs + src/road-network.json
+ src/vehicles-ui.js (طبقة العرض)."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
parts = []
for name in ("road-detector.js", "road-centerline.js",
             "vehicle-system.js", "road-pathfinder.js", "people-gates.js"):
    code = (ROOT / "src" / name).read_text(encoding="utf-8")
    code = re.sub(r"^import .*;$", "", code, flags=re.M)
    code = re.sub(r"^export ", "", code, flags=re.M)
    parts.append("// ── src/" + name + " ──\n" + code)
core = "\n".join(parts) + """
// واجهة RoadSystem: isRoad / validatePath / getRoadPath
function createRoadSystem(net) {
  return {
    roadMask: function (x, y) { return roadMaskAt(net, x, y); },
    isRoad: function (x, y) { return isRoad(net, x, y); },
    validatePath: function (path, vehicle) {
      return validatePath(net, path, vehicle || VEHICLE_CONFIG.bike);
    },
    getRoadPath: function (from, to, vehicle) {
      return getRoadPath(net, from, to, vehicle || VEHICLE_CONFIG.bike);
    },
  };
}
"""
data = json.loads((ROOT / "src/road-network.json").read_text(encoding="utf-8"))
compact = {
    "map_size": data["map_size"],
    "segments": [s for s in data["segments"] if s["valid"]],
}
ui_layer = (ROOT / "src/vehicles-ui.js").read_text(encoding="utf-8")
block = (
    "/* VEHICLES-CORE: مولّد من src/vehicles-core.mjs + road-network.json"
    " بواسطة tools/sync-ui.py — لا تعدّله هنا مباشرة */\n"
    + core
    + "\nvar ROAD_DATA=" + json.dumps(compact, separators=(",", ":")) + ";\n"
    + ui_layer
)

ui_path = ROOT / "src/ui.html"
ui = ui_path.read_text(encoding="utf-8")
# مقياس الأشخاص: مصدره الوحيد src/human-scale.js ويُضمّن في الواجهة
human = (ROOT / "src/human-scale.js").read_text(encoding="utf-8")
human = re.sub(r"^export ", "", human, flags=re.M)
human_block = ("/* HUMAN-SCALE: مولّد من src/human-scale.js بواسطة tools/sync-ui.py"
               " — لا تعدّله هنا مباشرة */\n" + human + "/* /HUMAN-SCALE */")
if "/* HUMAN-SCALE" in ui:
    hs = ui.index("/* HUMAN-SCALE")
    he = ui.index("/* /HUMAN-SCALE */", hs) + len("/* /HUMAN-SCALE */")
    ui = ui[:hs] + human_block + ui[he:]
start_marker = "/* VEHICLES-CORE"
if start_marker in ui:
    start = ui.index(start_marker)
    end = ui.index("/* /VEHICLES-CORE */", start) + len("/* /VEHICLES-CORE */")
    ui = ui[:start] + block + "\n/* /VEHICLES-CORE */" + ui[end:]
else:
    # أول مرة: استبدال كتلة حركة المركبات القديمة
    start = ui.index("/* حركة المركبات")
    end = ui.index("async function dispatchMission", start)
    ui = ui[:start] + block + "\n/* /VEHICLES-CORE */\n" + ui[end:]
ui_path.write_text(ui, encoding="utf-8")

wk_path = ROOT / "src/worker.js"
wk = wk_path.read_text(encoding="utf-8")
h_start = wk.index("const HTML = `") + len("const HTML = `")
h_end = wk.index("`;", h_start)
wk = wk[:h_start] + ui + wk[h_end:]
wk_path.write_text(wk, encoding="utf-8")
print("اتزامنت الواجهة والنواة وworker.js، مقاطع صالحة:", len(compact["segments"]))
