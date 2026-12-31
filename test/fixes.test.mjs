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
  const [a,b]=await Promise.all([
    call(env,"/api/upgrade",{method:"POST",token,body:{building:"palace"}}),
    call(env,"/api/train",{method:"POST",token,body:{building:"bikers",count:5}}),
  ]);
  assert.deepEqual([a.status,b.status].sort(),[200,409]);
  const st=await call(env,"/api/state",{token});
  assert.ok(st.data.money===9500||st.data.money===9500);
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
