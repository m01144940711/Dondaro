// مدينة واحدة فقط: فيرونا نوار من مصدر مركزي، بلا اختيار مدن،
// وتوافق اللاعبين القدامى دون فقد بياناتهم.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";

const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
const src = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
const OLD = ["نابولي","باليرمو","ريدجو كالابريا","ساو باولو","ريو دي جانيرو","مكسيكو سيتي","نيويورك","شيكاغو"];

function makeDb(rows = new Map()) {
  return {
    rows,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async run() {
          if (/INSERT INTO players/i.test(sql)) {
            const [token,id,name,city,level,money,prestige,heat,state,created] = args;
            rows.set(token,{token,id,name,city,level,money,prestige,heat,state,created});
          } else if (/UPDATE players/i.test(sql)) {
            const [name,city,level,money,prestige,heat,state,token] = args;
            const row = rows.get(token); if (row) Object.assign(row,{name,city,level,money,prestige,heat,state});
          }
          return { success: true, meta: { changes: 1 } };
        },
        async first() { return rows.get(args[0]) || null; },
        async all() { return { results: [...rows.values()].map(r=>({name:r.name,city:r.city,level:r.level,prestige:r.prestige})) }; },
      };
      return stmt;
    },
  };
}
async function call(env, path, { method="GET", body, token } = {}) {
  const res = await worker.fetch(new Request("https://x.test"+path, {
    method, headers: { "Content-Type":"application/json", ...(token?{Authorization:"Bearer "+token}:{}) },
    body: body ? JSON.stringify(body) : undefined,
  }), env);
  return { status: res.status, data: await res.json().catch(()=>null) };
}

test("لا اختيار مدن في الواجهة ولا بقايا CITY_TZ/geolocation", () => {
  assert.ok(!ui.includes('id="city"'));
  assert.ok(!src.includes("CITY_TZ") && !src.includes("geolocation"));
  for (const c of OLD) assert.ok(!ui.includes(c) && !src.includes(c), c);
  assert.match(src, /const CITY = "فيرونا نوار"/);
  assert.match(src, /city: CITY/);
});

test("تسجيل جديد بلا مدينة، وعميل قديم بمدينة قديمة يُتجاهل", async () => {
  const env = { DB: makeDb() };
  const a = await call(env, "/api/register", { method:"POST", body:{ name:"جديد" } });
  assert.equal(a.status, 200); assert.equal(a.data.player.city, "فيرونا نوار");
  assert.equal(a.data.player.world.city, "فيرونا نوار");
  const b = await call(env, "/api/register", { method:"POST", body:{ name:"قديم", city:"شيكاغو" } });
  assert.equal(b.status, 200); assert.equal(b.data.player.city, "فيرونا نوار");
});

test("لاعب قديم بمدينة محفوظة قديمة يتحمل ببياناته ويظهر في فيرونا نوار", async () => {
  const env = { DB: makeDb() };
  const reg = await call(env, "/api/register", { method:"POST", body:{ name:"زعيم قديم" } });
  assert.equal(reg.status, 200);
  const row = env.DB.rows.get(reg.data.token);
  row.city = "نابولي"; row.money = 54321; row.prestige = 42; row.level = 7;
  const st = await call(env, "/api/state", { token: reg.data.token });
  assert.equal(st.status, 200);
  assert.equal(st.data.city, "فيرونا نوار");
  assert.equal(st.data.money, 54321); assert.equal(st.data.prestige, 42);
  const lb = await call(env, "/api/leaderboard");
  assert.equal(lb.data[0].city, "فيرونا نوار");
});
