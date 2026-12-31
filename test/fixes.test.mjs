import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
const wk = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");

test("فتح المبنى مرة واحدة: pointerup فقط بلا onclick", () => {
  assert.ok(!ui.includes('onclick="openBuilding'));
  assert.equal((ui.match(/openBuilding\(b\.getAttribute/g) || []).length, 1);
});
test("الشخصيات تتوقف Idle أثناء اللقاء", () => {
  assert.match(ui, /pauseUntil=meetUntil/);
  assert.match(ui, /meetingPause[\s\S]*idle\.setEffectiveWeight\(1\)/);
});
test("مضلعات 24 مبنى والضغط على كامل القطعة clip-path", () => {
  const m = ui.match(/var BUILDING_POLYGONS=(\{.*?\});\nvar hotspotSig/);
  assert.ok(m); assert.equal(Object.keys(JSON.parse(m[1])).length, 24);
  assert.match(ui, /clip-path:polygon/);
});
test("زر تنفيذ في مهمة وحركة مركبات على الشوارع", () => {
  assert.match(ui, /تنفيذ في مهمة/);
  assert.match(ui, /streetRoute/); assert.match(ui, /startVehicleMission/);
  assert.match(wk, /\/api\/dispatch/);
});
class FakeKV { constructor(){this.map=new Map()} async get(k){return this.map.get(k)||null} async put(k,v){this.map.set(k,v)} }
class FakeD1 {
  constructor(){this.rows=new Map()}
  prepare(sql){const db=this;let args=[];const stmt={bind(...a){args=a;return stmt},
    async run(){
      if(/INSERT INTO players/i.test(sql)){const [token,id,name,city,level,money,prestige,heat,state,created]=args;db.rows.set(token,{token,id,name,city,level,money,prestige,heat,state,created});return{success:true,meta:{changes:1}}}
      if(/UPDATE players/i.test(sql)){const [name,city,level,money,prestige,heat,state,token,ver]=args;const row=db.rows.get(token);const cur=row?(JSON.parse(row.state)._v||0):-1;
        if(!row||cur!==ver)return{success:true,meta:{changes:0}};
        Object.assign(row,{name,city,level,money,prestige,heat,state});return{success:true,meta:{changes:1}}}
      return{success:true,meta:{changes:0}}},
    async first(){return db.rows.get(args[0])||null},
    async all(){return{results:[]}}};return stmt}
}
async function call(env,path,{method="GET",token,body}={}){
  const headers={"Content-Type":"application/json"}; if(token)headers.Authorization="Bearer "+token;
  const res=await worker.fetch(new Request("http://localhost"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env);
  const text=await res.text(); let data; try{data=JSON.parse(text)}catch{data=text}
  return{status:res.status,data,text};
}
test("تزامن الطلبات لا يفقد تحديثًا: واحد ينجح والتاني 409", async () => {
  const env={DONDARO_KV:new FakeKV(),DB:new FakeD1()};
  const reg=await call(env,"/api/register",{method:"POST",body:{name:"دون",city:"نابولي"}});
  const token=reg.data.token;
  // قيم مختلفة عمدًا: ترقية القصر 500، تدريب 3 دراجين 300 — عشان نعرف مين كسب بالظبط
  const [a,b]=await Promise.all([
    call(env,"/api/upgrade",{method:"POST",token,body:{building:"palace"}}),
    call(env,"/api/train",{method:"POST",token,body:{building:"bikers",count:3}}),
  ]);
  assert.deepEqual([a.status,b.status].sort(),[200,409]);
  const st=await call(env,"/api/state",{token});
  const palace=st.data.buildings.find(x=>x.id==="palace");
  const bikers=st.data.buildings.find(x=>x.id==="bikers");
  const trained=(bikers.units||[]).reduce((n,u)=>n+(u.owned||0),0);
  if(a.status===200){ // الترقية كسبت: 10000-500=9500 وقصر 2 وبلا تدريب
    assert.equal(st.data.money,9500); assert.equal(palace.level,2); assert.equal(trained,0);
  }else{ // التدريب كسب: 10000-300=9700 و3 دراجين وقصر 1
    assert.equal(st.data.money,9700); assert.equal(palace.level,1); assert.equal(trained,3);
  }
  // الخاسر يعيد المحاولة بعد التحديث فينجح، والمحصلة النهائية 10000-500-300=9200 بلا فقد
  const retry=a.status===409
    ? await call(env,"/api/upgrade",{method:"POST",token,body:{building:"palace"}})
    : await call(env,"/api/train",{method:"POST",token,body:{building:"bikers",count:3}});
  assert.equal(retry.status,200,retry.text);
  const st2=await call(env,"/api/state",{token});
  assert.equal(st2.data.money,9200);
  assert.equal(st2.data.buildings.find(x=>x.id==="palace").level,2);
  assert.equal((st2.data.buildings.find(x=>x.id==="bikers").units||[]).reduce((n,u)=>n+(u.owned||0),0),3);
});
test("قصر الزعيم لحد 50 وتنفيذ مهمة بعد التجنيد بلا تلقائي", async () => {
  const env={DONDARO_KV:new FakeKV(),DB:new FakeD1()};
  const reg=await call(env,"/api/register",{method:"POST",body:{name:"دون",city:"نابولي"}});
  const token=reg.data.token;
  assert.equal(reg.data.player.buildings.find(b=>b.id==="palace").max_level,50);
  const noTroops=await call(env,"/api/dispatch",{method:"POST",token,body:{building:"bikers"}});
  assert.equal(noTroops.status,400);
  await call(env,"/api/train",{method:"POST",token,body:{building:"bikers",count:10}});
  const dsp=await call(env,"/api/dispatch",{method:"POST",token,body:{building:"bikers"}});
  assert.equal(dsp.status,200,dsp.text);
  assert.ok(dsp.data.player.dispatch.ends_at>dsp.data.player.dispatch.started_at);
  const again=await call(env,"/api/dispatch",{method:"POST",token,body:{building:"bikers"}});
  assert.equal(again.status,400);
});

test("صور الحوار ملائمة كاملة داخل الإطار بلا تغطية للنص", () => {
  assert.match(ui, /إصلاح صور الحوار/);
  assert.match(ui, /\.cine-char,\.dlg-hero\.cine-char\{position:relative!important/);
  assert.match(ui, /background-size:contain!important/);
  assert.match(ui, /\.cine-choices\{position:static!important/);
  assert.match(ui, /\.cine-bar\{position:relative!important/);
});

test("تركيب زر تنفيذ المهمة سليم وواجهة استلام النتيجة موجودة", () => {
  assert.ok(ui.includes('onclick="dispatchMission(')); assert.ok(ui.includes("')\">⚔️ تنفيذ في مهمة"));
  assert.ok(!ui.includes("dispatchMission(\\''+id+'\\')>"), "علامة تنصيص الزر مش مكسورة");
  assert.match(ui, /استلام نتيجة المهمة والمكافآت/);
  assert.match(ui, /async function claimDispatch\(\)[\s\S]*\/api\/dispatch-claim[\s\S]*showResultScreen/);
  assert.match(wk, /effects: \{ money: reward, prestige: 1, injured \}/);
});

// --- مراجعة ChatGPT التانية: مسارات شوارع فعلية + قوات وإصابات ---
function loadStreetSystem() {
  const polys = ui.match(/var BUILDING_POLYGONS=(\{.*?\});\nvar hotspotSig/)[1];
  const start = ui.indexOf("/* VEHICLES-CORE");
  const end = ui.indexOf("async function dispatchMission");
  const code = "var BUILDING_POLYGONS=" + polys + ";\n" + ui.slice(start, end) +
    "\nreturn {streetRoute, streetGate, validateStreetRoute, pointOnAsphalt, ASPHALT_SEGMENTS, STREET_X, STREET_Y, BUILDING_POLYGONS};";
  return new Function(code)();
}
function testPointInPolygon(p, poly) {
  // تنفيذ مستقل في الاختبار: نقطة على الحد مش جوه.
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    const cross = (p[0]-a[0])*(b[1]-a[1]) - (p[1]-a[1])*(b[0]-a[0]);
    const dot = (p[0]-a[0])*(p[0]-b[0]) + (p[1]-a[1])*(p[1]-b[1]);
    if (Math.abs(cross) < 1e-9 && dot <= 1e-9) return false;
  }
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > p[1]) !== (yj > p[1])) && p[0] < (xj-xi)*(p[1]-yi)/(yj-yi)+xi) inside = !inside;
  }
  return inside;
}
function segmentHitsPolygon(a, b, poly) {
  for (let i = 1; i < 400; i++) {
    const t = i / 400;
    if (testPointInPolygon([a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t], poly)) return true;
  }
  return false;
}
test("مسارات المركبات على الأسفلت الظاهر في الخريطة بس", () => {
  const { streetRoute, pointOnAsphalt } = loadStreetSystem();
  const origins = ["bikers", "mercenaries", "garage", "palace", "port", "range"];
  const dests = [[32.1, 87.4], [94.8, 26.2]]; // داخل السور وبوابة شرقية على الشبكة المستخرجة
  for (const origin of origins) for (const dest of dests) {
    const route = streetRoute(origin, dest, dest[0] >= 100);
    assert.ok(route && route.length >= 2, origin + " route missing");
    assert.deepEqual(route[route.length - 1], dest);
    // كل نقطة مرسومة على المسار، بعينات كثيفة، على مقطع أسفلت متتبع بصريًا
    for (let i = 1; i < route.length; i++) {
      const a = route[i-1], b = route[i];
      assert.ok(Math.abs(a[0]-b[0]) < 1e-9 || Math.abs(a[1]-b[1]) < 1e-9,
        origin + " segment " + i + " not axis-aligned: " + a + "->" + b);
      const steps = Math.max(2, Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1]) * 20));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const q = [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
        assert.ok(pointOnAsphalt(q), origin + "->" + dest + " off asphalt at " + q);
        // ممنوع تكرار عيب لقطة محمد: فوق السوق أو جوه قصر الزعيم
        assert.ok(!(q[0] > 10 && q[0] < 31 && q[1] > 26 && q[1] < 37),
          origin + " route over market at " + q);
        assert.ok(!(q[0] > 35 && q[0] < 65 && q[1] > 27 && q[1] < 37),
          origin + " route through palace at " + q);
      }
    }
  }
  // مسار الدراجين على خطوط منتصف الشبكة المستخرجة من الصورة
  const bikersRoute = streetRoute("bikers", [32.1, 87.4]);
  assert.deepEqual(bikersRoute[0], [66.5, 9.5]); // أقرب شارع حقيقي بالبكسل (116.4px شرقًا) بعد استبعاد خط x=47.4 الوهمي فوق المباني
  assert.deepEqual(bikersRoute[bikersRoute.length - 1], [32.1, 87.4]);
  // نقاط العيب القديمة مش أسفلت: x=32.1 في المسكن، x=48 في القصر، قلب السوق
  assert.equal(pointOnAsphalt([32.1, 20]), false);
  assert.equal(pointOnAsphalt([48, 31]), false);
  assert.equal(pointOnAsphalt([20, 31.4]), false);
  assert.equal(pointOnAsphalt([97, 98.7]), false);
});
function finishDispatch(env, token) {
  const row = env.DB.rows.get(token);
  const state = JSON.parse(row.state);
  state.dispatch.ends_at = Math.floor(Date.now()/1000) - 1;
  row.state = JSON.stringify(state);
}
test("القوات تتخصم عند الإرسال وترجع السليمة والمصاب للمستشفى", async () => {
  const env = { DONDARO_KV: new FakeKV(), DB: new FakeD1() };
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "دون", city: "نابولي" } });
  const token = reg.data.token;
  await call(env, "/api/train", { method: "POST", token, body: { building: "bikers", units: { "الدراجين": 6, "دراجون هجوميون": 4 } } });
  await call(env, "/api/train", { method: "POST", token, body: { building: "mercenaries", count: 5 } });
  const dsp = await call(env, "/api/dispatch", { method: "POST", token, body: { building: "bikers" } });
  assert.equal(dsp.status, 200, dsp.text);
  assert.deepEqual(dsp.data.player.dispatch.units, { "الدراجين": 6, "دراجون هجوميون": 4 });
  assert.equal(dsp.data.player.troops["الدراجين"] || 0, 0, "المرسلة مش متاحة");
  assert.equal(dsp.data.player.troops["المرتزقة"], 5);
  // ممنوع مهمة تانية والقوات المرسلة ما ترجعش قبل عودتها
  const second = await call(env, "/api/dispatch", { method: "POST", token, body: { building: "mercenaries" } });
  assert.equal(second.status, 400);
  const earlyClaim = await call(env, "/api/dispatch-claim", { method: "POST", token, body: {} });
  assert.equal(earlyClaim.status, 400);
  finishDispatch(env, token);
  // نتيجة منتهية لم تُستلم: ممنوع مهمة جديدة، والنتيجة ما تضيعش مع إجراء تاني
  const blocked = await call(env, "/api/dispatch", { method: "POST", token, body: { building: "mercenaries" } });
  assert.equal(blocked.status, 400);
  await call(env, "/api/language", { method: "POST", token, body: { lang: "ar" } });
  const st = await call(env, "/api/state", { token });
  assert.ok(st.data.dispatch, "نتيجة المهمة المنتهية لسه محفوظة");
  const moneyBefore = st.data.money;
  const claim = await call(env, "/api/dispatch-claim", { method: "POST", token, body: {} });
  assert.equal(claim.status, 200, claim.text);
  assert.equal(claim.data.player.money, moneyBefore + 400); // 200 + 10*20
  assert.equal(claim.data.player.troops["الدراجين"], 5); // مصاب واحد من النوع الأكبر
  assert.equal(claim.data.player.troops["دراجون هجوميون"], 4);
  assert.equal(claim.data.player.hospital_injured, 1);
  assert.deepEqual(claim.data.player.hospital_units, { "الدراجين": 1 });
  assert.equal(claim.data.player.dispatch, null);
  // تكرار الاستلام مرفوض والمكافأة والخصم ما يتكرروش
  const again = await call(env, "/api/dispatch-claim", { method: "POST", token, body: {} });
  assert.equal(again.status, 400);
  const st2 = await call(env, "/api/state", { token });
  assert.equal(st2.data.money, moneyBefore + 400);
  assert.equal(st2.data.hospital_injured, 1);
  assert.equal(st2.data.troops["الدراجين"], 5);
});
test("تزامن الإرسال والاستلام لا يكرر الخصم ولا المكافأة", async () => {
  const env = { DONDARO_KV: new FakeKV(), DB: new FakeD1() };
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "دون", city: "نابولي" } });
  const token = reg.data.token;
  await call(env, "/api/train", { method: "POST", token, body: { building: "bikers", count: 10 } });
  const sends = await Promise.all([
    call(env, "/api/dispatch", { method: "POST", token, body: { building: "bikers" } }),
    call(env, "/api/dispatch", { method: "POST", token, body: { building: "bikers" } }),
  ]);
  assert.deepEqual(sends.map(r => r.status).sort(), [200, 409]);
  let st = await call(env, "/api/state", { token });
  assert.equal(st.data.dispatch.troops, 10);
  assert.equal(st.data.troops["الدراجين"] || 0, 0, "اتخصمت مرة واحدة بس");
  finishDispatch(env, token);
  const moneyBefore = (await call(env, "/api/state", { token })).data.money;
  const claims = await Promise.all([
    call(env, "/api/dispatch-claim", { method: "POST", token, body: {} }),
    call(env, "/api/dispatch-claim", { method: "POST", token, body: {} }),
  ]);
  assert.deepEqual(claims.map(r => r.status).sort(), [200, 409]);
  st = await call(env, "/api/state", { token });
  assert.equal(st.data.money, moneyBefore + 400, "المكافأة مرة واحدة");
  assert.equal(st.data.troops["الدراجين"], 9, "رجع 9 مرة واحدة");
  assert.equal(st.data.hospital_injured, 1, "مصاب واحد مرة واحدة");
  assert.equal(st.data.dispatch, null);
});

// --- مراجعة ChatGPT التالتة: بوابة صالحة أو خطأ + D1 حقيقي ---
import { DatabaseSync } from "node:sqlite";

// محاكاة دقيقة لـD1: قاعدة SQLite حقيقية بتنفذ SQL العامل نفسه حرفيًا
// (بما فيه json_extract وON CONFLICT)، وكل Statement بيتنفذ ذريًا مرة
// واحدة زي D1، فالتزامن بيحصل عند نقاط الـawait بس. ده مش FakeD1 بيقلد
// المنطق يدويًا؛ نجاحه يثبت سلوك SQL الفعلي على محرك SQLite اللي D1 مبني عليه.
class SqliteD1 {
  constructor() {
    this.db = new DatabaseSync(":memory:");
    this.db.exec(
      "CREATE TABLE players (token TEXT PRIMARY KEY, id TEXT, name TEXT, city TEXT," +
      " level INTEGER, money INTEGER, prestige INTEGER, heat INTEGER, state TEXT, created INTEGER)"
    );
  }
  prepare(sql) {
    const db = this.db; let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async run() {
        const r = db.prepare(sql).run(...args);
        return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
    };
    return stmt;
  }
  row(token) { return this.db.prepare("SELECT * FROM players WHERE token = ?").get(token); }
}

test("مسار غير صالح أو وجهة لا تُوصَل: null وخطأ، مش نقطة عشوائية", () => {
  const { streetRoute, ASPHALT_SEGMENTS, BUILDING_POLYGONS } = loadStreetSystem();
  const palaceCenter = BUILDING_POLYGONS.palace.center;
  // وجهة جوه مبنى: مفيش بوابة صالحة ليها
  assert.equal(streetRoute("bikers", palaceCenter, false), null);
  // مبنى بداية غير معروف / إحداثيات فاسدة / بره الخريطة
  assert.equal(streetRoute("no-such-building", [18, 86.8], false), null);
  assert.equal(streetRoute("bikers", [NaN, 50], false), null);
  assert.equal(streetRoute("bikers", [150, 50], false), null);
  assert.equal(streetRoute("bikers", null, false), null);
  assert.equal(streetRoute("bikers", [97, 98.7], true), null); // وجهة قديمة بره الأسفلت
  // شبكة شوارع فاضية = تعذر وصول كامل
  const empty = loadStreetSystem();
  empty.ASPHALT_SEGMENTS.length = 0;
  assert.equal(empty.streetRoute("bikers", [18, 86.8], false), null);
});

test("validateStreetRoute يرفض القطر وعبور المباني ويقبل المسار الصالح", () => {
  const polys = ui.match(/var BUILDING_POLYGONS=(\{.*?\});\nvar hotspotSig/)[1];
  const start = ui.indexOf("/* VEHICLES-CORE");
  const end = ui.indexOf("async function dispatchMission");
  const code = "var BUILDING_POLYGONS=" + polys + ";\n" + ui.slice(start, end) +
    "\nreturn {streetRoute, streetGate, validateStreetRoute, pointOnAsphalt, BUILDING_POLYGONS};";
  const { streetRoute, streetGate, validateStreetRoute, BUILDING_POLYGONS } = new Function(code)();
  const from = BUILDING_POLYGONS.bikers.center, to = [32.1, 87.4];
  const good = streetRoute("bikers", to, false);
  assert.ok(good && validateStreetRoute(good, from, to, "bikers"));
  // خط مباشر مائل من المبنى للوجهة: مرفوض
  assert.equal(validateStreetRoute([from, to], from, to, "bikers"), false);
  // مسارات محورية لكنها مش على الأسفلت الظاهر: مرفوضة
  const c = BUILDING_POLYGONS.palace.center;
  assert.equal(validateStreetRoute([[48, 25.9], [48, 37.9]], [48, 25.9], [48, 37.9], null), false);
  assert.equal(validateStreetRoute([[32.1, 15.8], [32.1, 25.9]], [32.1, 15.8], [32.1, 25.9], null), false);
  assert.deepEqual(streetGate(from, "bikers"), [66.5, 9.5]); // أقرب بوابة حقيقية بالبكسل 1152×2048، لا خط x=47.4 الوهمي
  // بوابة لنقطة جوه مبنى من غير استثناء: null مش أول مرشح
  assert.equal(streetGate(c, null), null);
  // نقطة نهاية غلط أو بره الحدود: مرفوض
  assert.equal(validateStreetRoute(good, from, [32.1, 90], "bikers"), false);
});

test("startVehicleMission يوقف الحركة ويظهر خطأ عند تعذر المسار", () => {
  const polys = ui.match(/var BUILDING_POLYGONS=(\{.*?\});\nvar hotspotSig/)[1];
  const start = ui.indexOf("/* VEHICLES-CORE");
  const end = ui.indexOf("async function dispatchMission");
  const alerts = [];
  const layer = { innerHTML: "مركبات قديمة", querySelectorAll: () => [] };
  const code = "var BUILDING_POLYGONS=" + polys + ";\n" +
    "var window={console:console};\n" + ui.slice(start, end) +
    "\nreturn {startVehicleMission};";
  const { startVehicleMission } = new Function("el", "alert", code)(
    () => layer, (m) => alerts.push(m));
  assert.equal(startVehicleMission("no-such-building"), false);
  assert.equal(layer.innerHTML, "مركبات قديمة", "فشل العرض لا يمسح مركبات قائمة ولا يلغي المهمة");
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /تعذر تحريك المركبات بصريًا/);
  assert.match(alerts[0], /المهمة نفسها شغالة/);
});

test("حفظ D1 على SQLite حقيقي: تزامن بلا فقد ونسخة version دقيقة", async () => {
  const env = { DONDARO_KV: new FakeKV(), DB: new SqliteD1() };
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "دون", city: "نابولي" } });
  assert.equal(reg.status, 200, reg.text);
  const token = reg.data.token;
  const v0 = JSON.parse(env.DB.row(token).state)._v;
  const [a, b] = await Promise.all([
    call(env, "/api/upgrade", { method: "POST", token, body: { building: "palace" } }),
    call(env, "/api/train", { method: "POST", token, body: { building: "bikers", count: 3 } }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  // الصف الفعلي في SQLite: حفظ واحد بس نجح، و_v زادت مرة واحدة
  let row = env.DB.row(token);
  assert.equal(JSON.parse(row.state)._v, v0 + 1);
  assert.equal(row.money, a.status === 200 ? 9500 : 9700);
  const retry = a.status === 409
    ? await call(env, "/api/upgrade", { method: "POST", token, body: { building: "palace" } })
    : await call(env, "/api/train", { method: "POST", token, body: { building: "bikers", count: 3 } });
  assert.equal(retry.status, 200, retry.text);
  row = env.DB.row(token);
  assert.equal(row.money, 9200);
  assert.equal(JSON.parse(row.state)._v, v0 + 2);
});

test("إرسال واستلام المهمة على SQLite حقيقي بلا تكرار عند التزامن", async () => {
  const env = { DONDARO_KV: new FakeKV(), DB: new SqliteD1() };
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "دون", city: "نابولي" } });
  const token = reg.data.token;
  await call(env, "/api/train", { method: "POST", token, body: { building: "bikers", count: 10 } });
  const sends = await Promise.all([
    call(env, "/api/dispatch", { method: "POST", token, body: { building: "bikers" } }),
    call(env, "/api/dispatch", { method: "POST", token, body: { building: "bikers" } }),
  ]);
  assert.deepEqual(sends.map(r => r.status).sort(), [200, 409]);
  // إنهاء المهمة في الصف الفعلي من غير تغيير _v
  const row = env.DB.row(token);
  const state = JSON.parse(row.state);
  state.dispatch.ends_at = Math.floor(Date.now() / 1000) - 1;
  env.DB.db.prepare("UPDATE players SET state = ? WHERE token = ?").run(JSON.stringify(state), token);
  const moneyBefore = env.DB.row(token).money;
  const claims = await Promise.all([
    call(env, "/api/dispatch-claim", { method: "POST", token, body: {} }),
    call(env, "/api/dispatch-claim", { method: "POST", token, body: {} }),
  ]);
  assert.deepEqual(claims.map(r => r.status).sort(), [200, 409]);
  const finalRow = env.DB.row(token);
  const finalState = JSON.parse(finalRow.state);
  assert.equal(finalRow.money, moneyBefore + 400, "المكافأة مرة واحدة في القاعدة الفعلية");
  assert.equal(finalState.troops["الدراجين"], 9);
  assert.equal(finalState.hospital_injured, 1);
  assert.equal(finalState.dispatch, null);
});
