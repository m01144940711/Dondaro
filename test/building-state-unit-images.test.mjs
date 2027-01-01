import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import worker from "../src/worker.js";
import { UNIT_IMAGE_BASE64, embeddedUnitImage } from "../src/unit-images.js";

class FakeKV {
  constructor() { this.map = new Map(); }
  async get(key, options) {
    if (!this.map.has(key)) return null;
    const value = this.map.get(key);
    if (options?.type === "arrayBuffer") {
      if (value instanceof Uint8Array)
        return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
      return new TextEncoder().encode(String(value)).buffer;
    }
    return value;
  }
  async put(key, value) { this.map.set(key, value); }
}
class FakeD1 {
  constructor() { this.rows = new Map(); }
  prepare(sql) {
    const db = this; let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async run() {
        if (/INSERT INTO players/i.test(sql)) {
          const [token,id,name,city,level,money,prestige,heat,state,created] = args;
          db.rows.set(token, { token,id,name,city,level,money,prestige,heat,state,created });
        } else if (/UPDATE players/i.test(sql)) {
          const [name,city,level,money,prestige,heat,state,token,ver] = args;
          const row = db.rows.get(token);
          const cur = row ? (JSON.parse(row.state)._v || 0) : -1;
          if (!row || cur !== ver) return { success: true, meta: { changes: 0 } };
          Object.assign(row, { name,city,level,money,prestige,heat,state });
        }
        return { success: true, meta: { changes: 1 } };
      },
      async first() { return db.rows.get(args[0]) || null; },
      async all() { return { results: [] }; },
    };
    return stmt;
  }
}
const makeEnv = () => ({ DONDARO_KV: new FakeKV(), DB: new FakeD1() });
async function call(env, path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await worker.fetch(new Request("http://localhost" + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch {}
  return { res, status: res.status, data, text };
}
async function playerAt(level, buildingLevels = {}) {
  const env = makeEnv();
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "زعيم حالة المباني" } });
  assert.equal(reg.status, 200, reg.text);
  const row = env.DB.rows.get(reg.data.token);
  const state = JSON.parse(row.state);
  state.xp = 40 * (level - 1) + 10 * (level - 1) * (level - 1);
  state.last_income = Math.floor(Date.now() / 1000);
  Object.assign(state.buildings, buildingLevels);
  row.level = level; row.money = 500000; row.state = JSON.stringify(state);
  const stateRes = await call(env, "/api/state", { token: reg.data.token });
  assert.equal(stateRes.status, 200, stateRes.text);
  return { env, token: reg.data.token, player: stateRes.data };
}

const FUTURE = [
  ["training_center",30],["residence",32],["heliport",34],["market",36],
  ["workshop",38],["fuel",40],["safehouse",42],["weapons",44],
  ["prison",46],["power",48],["station",50],
];
const FUNCTIONAL = ["palace","training","bikers","mercenaries","hospital","garage",
  "range","tower","casino","bank","port","police","court"];

test("حالة كل مبنى من السيرفر: مقفول قبل المستوى وبعده إن غير منفذ، ومفتوح فقط للمنفذ", async () => {
  for (const level of [1, 29, 30, 31, 32, 50, 60]) {
    const { player } = await playerAt(level, { training_center: 4, residence: 3, market: 2 });
    assert.equal(player.buildings.length, 24);
    for (const b of player.buildings) {
      assert.equal(b.locked, !b.open, `${b.id} locked/open عند مستوى ${level}`);
      assert.equal(b.display_level, b.open ? b.level : b.unlock_level,
        `${b.id} display_level عند مستوى ${level}`);
      if (b.locked) {
        assert.match(b.state_status, /^locked_/);
        assert.ok(b.state_reason);
        assert.equal(b.development_eligible, false);
        assert.equal(b.mission_ready, false);
        assert.equal(b.upgrade_cost, null);
        assert.deepEqual(b.units, []);
        assert.deepEqual(b.staff, []);
        assert.deepEqual(b.characters, []);
        assert.deepEqual(b.applicants, []);
        assert.equal(b.skill_max_rank, 0);
        assert.equal(b.trainable, false);
      } else {
        assert.ok(FUNCTIONAL.includes(b.id), `${b.id} المفتوح لازم يكون منفذًا`);
        assert.equal(b.implemented, true);
        assert.equal(b.development_enabled, true);
        assert.ok(b.level_reached);
      }
    }
    for (const [id, unlock] of FUTURE) {
      const b = player.buildings.find((x) => x.id === id);
      assert.equal(b.open, false, `${id} غير منفذ فلا يفتح عند ${level}`);
      assert.equal(b.locked, true);
      assert.equal(b.display_level, unlock);
      assert.equal(b.state_status, level < unlock ? "locked_level" : "locked_unimplemented");
    }
    for (const id of FUNCTIONAL) {
      const b = player.buildings.find((x) => x.id === id);
      assert.equal(b.open, true, id);
      assert.equal(b.locked, false, id);
      assert.match(b.state_status, /^open/);
    }
  }

  // لقطة محمد تحديدًا: مركز تدريب مستوى تطوير قديم 4 ولاعب بلغ الفتح.
  const { player } = await playerAt(31, { training_center: 4 });
  const tc = player.buildings.find((b) => b.id === "training_center");
  assert.deepEqual(
    [tc.level, tc.display_level, tc.locked, tc.open, tc.state_status, tc.upgrade_cost],
    [4, 30, true, false, "locked_unimplemented", null]);
});

test("صور أشخاص الدراجين والمرتزقة: 16 صورة مميزة مربوطة وموجودة وتتقدم من Worker", async () => {
  const { env, token, player } = await playerAt(60, { bikers: 8, mercenaries: 8 });
  const bikers = player.buildings.find((b) => b.id === "bikers");
  const mercenaries = player.buildings.find((b) => b.id === "mercenaries");
  assert.deepEqual(bikers.units.map((u) => u.name), [
    "الدراجين","دراجون هجوميون","صقور الأسفلت","ذئاب الطريق",
    "فرسان الليل","أشباح المحركات","أسطورة الدراجين","ملوك الأسفلت",
  ]);
  assert.deepEqual(mercenaries.units.map((u) => u.name), [
    "المرتزقة","قناصة مرتزقة","جنود الظل","محترفو الاقتحام",
    "قناصة النخبة","فرقة العاصفة","قوات العرش","الحرس الأسود",
  ]);
  const units = [...bikers.units, ...mercenaries.units];
  assert.equal(new Set(units.map((u) => u.image)).size, 16, "كل نوع بصورة مميزة");
  assert.equal(Object.keys(UNIT_IMAGE_BASE64).length, 16,
    "الصور الست عشرة مضمّنة نصيًا حتى ينجح فرع GitHub النظيف دون ملفات WebP ثنائية");
  const manifest = JSON.parse(readFileSync(
    new URL("../assets/asset-sizes-manifest.json", import.meta.url), "utf8"));
  for (const u of units) {
    assert.match(u.image, /^\/img\/unit-(biker|mercenary)-[a-z-]+\.webp\?v=1$/, u.name);
    const fileName = u.image.split("/").pop().split("?")[0];
    const bytes = embeddedUnitImage(fileName);
    assert.ok(bytes, u.image + " موجودة مضمّنة في الكود");
    assert.ok(bytes.length > 10000, u.image + " صورة فعلية لا أيقونة");
    assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), "RIFF");
    assert.equal(new TextDecoder().decode(bytes.subarray(8, 12)), "WEBP");
    assert.equal(manifest.assets[fileName].currentBytes, bytes.length, fileName);
    assert.equal(manifest.assets[fileName].sha256,
      createHash("sha256").update(bytes).digest("hex"), fileName);
    assert.equal(manifest.assets[fileName].delivery,
      "embedded-base64-in-src/unit-images.js", fileName);
    // KV فارغة عمدًا: النشر من الفرع وحده لازم يقدم الصورة.
    const img = await call(env, u.image);
    assert.equal(img.status, 200, u.image);
    assert.equal(img.res.headers.get("content-type"), "image/webp");
    assert.equal(Number(img.res.headers.get("content-length")), bytes.length);
    assert.match(img.res.headers.get("etag") || "", new RegExp(fileName));
  }
  const unknown = await call(env, "/img/unit-biker-not-real.webp");
  assert.equal(unknown.status, 404, "قائمة صور القوات دقيقة ولا تفتح مفاتيح KV عشوائية");
  const lockedTrain = await call(env, "/api/train", {
    method: "POST", token,
    body: { building: "training_center", count: 1 },
  });
  assert.equal(lockedTrain.status, 400);
  assert.equal(lockedTrain.data.code, "building_not_open");
});

test("واجهة المبنى والكروت لا تعرض اتفتح أو تطوير أو أيقونة بدل صورة للمقفول/القوات", async () => {
  const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
  const workerSource = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  assert.ok(workerSource.includes(ui), "Worker يحمل نفس واجهة ui.html");
  assert.match(ui, /if\(b\.locked\)\{[\s\S]*?المبنى مقفول[\s\S]*?bUpgrade'\)\.classList\.add\('hidden'\)/);
  assert.match(ui, /b\.locked\?' — 🔒 يفتح عند مستوى '/);
  assert.match(ui, /b\.future\s*\n?\s*\?'المبنى اتفتح يا زعيم/);
  assert.match(ui, /class="tc-photo"><img src="/);
  assert.match(ui, /\.tier-card \.tc-photo img\{[^}]*object-fit:contain/);
  assert.match(ui, /\.tier-grid\{display:grid;grid-template-columns:1fr 1fr/);
  assert.doesNotMatch(ui, /class="tc-icon">/);
  assert.match(ui, /b\.locked\?'🔒'\+.*b\.unlock_level.*:'★'\+.*b\.display_level/);

});
