import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { embeddedLegacyAsset, embeddedUnitImage } from "../src/unit-images.js";

const ALL_CHAPTER_IDS = ["palace2","train20","takeover","listen_family","first_item",
  "gate_guards","hospital2","tower2","army40","council1","casino2","bank2","port2",
  "items2","dialogues8","army70","port_deal"];
const xpFor = (level) => 40 * (level - 1) + 10 * (level - 1) * (level - 1);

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
  constructor() {
    this.rows = new Map();
    this.omitMetaInsert = false;
    this.omitMetaUpdate = false;
    this.forceUpdateChanges = null;
  }
  prepare(sql) {
    const db = this;
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async run() {
        if (/INSERT INTO players/i.test(sql)) {
          const [token,id,name,city,level,money,prestige,heat,state,created] = args;
          if (db.rows.has(token)) return { success: true, meta: { changes: 0 } };
          db.rows.set(token, { token,id,name,city,level,money,prestige,heat,state,created });
          return db.omitMetaInsert ? { success: true } : { success: true, meta: { changes: 1 } };
        }
        if (/UPDATE players/i.test(sql)) {
          if (db.omitMetaUpdate) return { success: true };
          if (db.forceUpdateChanges !== null)
            return { success: true, meta: { changes: db.forceUpdateChanges } };
          const [name,city,level,money,prestige,heat,state,token,ver] = args;
          const row = db.rows.get(token);
          const cur = row ? (JSON.parse(row.state)._v || 0) : -1;
          if (!row || cur !== ver) return { success: true, meta: { changes: 0 } };
          Object.assign(row, { name,city,level,money,prestige,heat,state });
          return { success: true, meta: { changes: 1 } };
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
async function register(env) {
  const r = await call(env, "/api/register", { method: "POST", body: { name: "زعيم أمان" } });
  assert.equal(r.status, 200, r.text);
  return r.data;
}
function patch(env, token, columns = {}, statePatch = {}) {
  const row = env.DB.rows.get(token);
  Object.assign(row, columns);
  const state = JSON.parse(row.state);
  Object.assign(state, statePatch);
  state.last_income = Math.floor(Date.now() / 1000);
  row.state = JSON.stringify(state);
  return row;
}
function savedState(env, token) {
  return JSON.parse(env.DB.rows.get(token).state);
}
function continuousChapter(extra = {}) {
  return { claimed: ALL_CHAPTER_IDS, takeover: 1,
    decisions: { council1: 1, port_deal: 1 }, ...extra };
}

test("PR8: مهمة مرتبطة فُتحت عند 9 تستمر عند حد 10 وتُصرف مرة واحدة", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  patch(env, token, { level: 31, money: 100000, prestige: 50, heat: 0 }, {
    xp: xpFor(31), gems: 20,
    buildings: { ...savedState(env, token).buildings, casino: 10 },
    counters: { dispatch_claims: 0, char_missions_total: 5 },
    chapter: continuousChapter({
      linked_mission: { seq: 7, building: "casino", level: 9,
        counter: "char_missions_total", baseline: 5 },
    }),
  });
  let state = await call(env, "/api/state", { token });
  assert.equal(state.status, 200, state.text);
  let current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
  assert.equal(current.id, "linked-7-casino");
  assert.equal(current.done, false);
  assert.equal(savedState(env, token).chapter.linked_mission.building, "casino");

  const row = env.DB.rows.get(token);
  const st = JSON.parse(row.state);
  st.counters.char_missions_total = 6;
  st.last_income = Math.floor(Date.now() / 1000);
  row.state = JSON.stringify(st);
  state = await call(env, "/api/state", { token });
  current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
  assert.equal(current.done, true);
  const moneyBefore = state.data.money;
  const gemsBefore = state.data.gems;
  const reward = current.reward;
  let claim = await call(env, "/api/chapter-mission",
    { method: "POST", token, body: { id: current.id, action: "claim" } });
  assert.equal(claim.status, 200, claim.text);
  assert.equal(claim.data.player.money, moneyBefore + reward.money);
  assert.equal(claim.data.player.gems, gemsBefore + reward.gems);
  claim = await call(env, "/api/chapter-mission",
    { method: "POST", token, body: { id: "linked-7-casino", action: "claim" } });
  assert.notEqual(claim.status, 200, "لا صرف ثانٍ لنفس المهمة المرتبطة");
  assert.equal(env.DB.rows.get(token).money, moneyBefore + reward.money);
});

test("PR8: لا مهمة جديدة لمبنى عند الحد الأقصى، وبيانات مرتبطة تالفة تُعزل ولا تضيع", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  const buildings = Object.fromEntries(
    Object.keys(savedState(env, token).buildings).map((id) => [id, id === "palace" ? 50 : 10]));
  patch(env, token, { level: 60, money: 100000 }, {
    xp: xpFor(60), buildings, chapter: continuousChapter(),
  });
  let state = await call(env, "/api/state", { token });
  assert.equal(state.data.chapter.current, null);
  assert.equal(state.data.chapter.waiting_for_eligible_building, true);

  const bad = { seq: 9, building: "casino", level: 9,
    counter: "char_missions_total", baseline: "bad" };
  patch(env, token, { level: 31 }, {
    xp: xpFor(31),
    buildings: { ...buildings, casino: 10 },
    counters: { dispatch_claims: 0, char_missions_total: 100 },
    chapter: continuousChapter({ linked_mission: bad }),
  });
  state = await call(env, "/api/state", { token });
  assert.equal(state.status, 200, state.text);
  const saved = savedState(env, token);
  assert.equal(saved.chapter.linked_mission, null);
  assert.ok(saved.chapter.quarantined_mission_data.some((x) =>
    x.key === "linked_mission" && x.item.baseline === "bad"),
  "البيانات التالفة محفوظة في العزل للمراجعة");
  assert.notEqual(state.data.chapter.current, "linked-9-casino");

  patch(env, token, {}, {
    counters: { dispatch_claims: 0, char_missions_total: 3 },
    chapter: continuousChapter({
      linked_mission: { seq: 10, building: "casino", level: 9,
        counter: "char_missions_total", baseline: 99 },
    }),
  });
  state = await call(env, "/api/state", { token });
  const current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
  assert.equal(current.id, "linked-10-casino");
  assert.equal(current.progress, 0, "baseline أكبر من العداد لا يكمل تلقائيًا");
  assert.equal(current.done, false);
});

test("PR8: مكافآت معلقة تُعاد حسابها وتُمنع مكرراتها وتُعزل غير المثبتة", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  const valid = { id: "pending-gen-4-casino-3", kind: "generated", seq: 4,
    building: "casino", target: 3,
    reward: { money: 999999999, gems: 9999, prestige: 99 } };
  patch(env, token, { level: 31, money: 1000, prestige: 50 }, {
    xp: xpFor(31), gems: 0,
    chapter: continuousChapter({ pending_mission_rewards: [
      valid,
      { ...valid, source_id: "gen-4-casino-3" },
      { id: "pending-gen-5-casino-3", source_id: "gen-999-casino-3",
        kind: "generated", seq: 5, building: "casino", target: 3,
        reward: { money: 500000, gems: 50, prestige: 3 } },
      { id: "x", kind: "mystery", seq: 6, building: "casino", target: 3,
        reward: { money: -100, gems: "bad", prestige: 99 } },
    ] }),
  });
  let state = await call(env, "/api/state", { token });
  assert.equal(state.status, 200, state.text);
  let current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
  assert.equal(current.pending_reward, true);
  assert.equal(current.source_id, "gen-4-casino-3", "source_id القديم الغائب يُستكمل");
  assert.ok(current.reward.money < 10000, "لا ثقة في مكافأة مخزنة ضخمة");
  assert.ok(current.reward.gems < 100 && current.reward.prestige <= 3);
  let saved = savedState(env, token);
  assert.equal(saved.chapter.pending_mission_rewards.length, 1);
  assert.ok(saved.chapter.quarantined_mission_data.length >= 3,
    "المكرر وغير المثبت محفوظان في العزل");

  const reward = current.reward;
  let claim = await call(env, "/api/chapter-mission",
    { method: "POST", token, body: { id: current.id, action: "claim" } });
  assert.equal(claim.status, 200, claim.text);
  assert.equal(claim.data.player.money, 1000 + reward.money);
  claim = await call(env, "/api/chapter-mission",
    { method: "POST", token, body: { id: "pending-gen-4-casino-3", action: "claim" } });
  assert.notEqual(claim.status, 200);
  assert.equal(env.DB.rows.get(token).money, 1000 + reward.money);
  saved = savedState(env, token);
  assert.equal(saved.chapter.pending_mission_rewards.length, 0);
});

test("PR8: إثبات الحفظ changes=1 فقط، والتعارض 409 وغير المؤكد 503", async () => {
  {
    const env = makeEnv();
    env.DB.omitMetaInsert = true;
    const r = await call(env, "/api/register", { method: "POST", body: { name: "زعيم" } });
    assert.equal(r.status, 503, r.text);
    assert.equal(r.data.code, "save_unconfirmed");
    assert.equal(r.data.token, undefined);
  }
  {
    const env = makeEnv();
    const { token } = await register(env);
    env.DB.omitMetaUpdate = true;
    const before = env.DB.rows.get(token).state;
    const r = await call(env, "/api/language",
      { method: "POST", token, body: { lang: "en" } });
    assert.equal(r.status, 503, r.text);
    assert.equal(r.data.code, "save_unconfirmed");
    assert.equal(env.DB.rows.get(token).state, before);
  }
  {
    const env = makeEnv();
    const { token } = await register(env);
    env.DB.forceUpdateChanges = 0;
    const r = await call(env, "/api/language",
      { method: "POST", token, body: { lang: "en" } });
    assert.equal(r.status, 409, r.text);
    assert.equal(r.data.code, "version_conflict");
  }
  const source = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  assert.match(source, /async function createPlayer/);
  assert.doesNotMatch(source, /INSERT INTO players[\s\S]{0,300}ON CONFLICT\(token\) DO UPDATE/);
});

test("PR8: طلبا استلام متزامنان ينجح واحد فقط ولا تتكرر المكافأة", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  patch(env, token, { level: 31, money: 1000, prestige: 50 }, {
    xp: xpFor(31), gems: 0,
    chapter: continuousChapter({ pending_mission_rewards: [
      { id: "pending-linked-3-casino", source_id: "linked-3-casino",
        kind: "linked", seq: 3, building: "casino", target: 3,
        reward: { money: 1, gems: 1, prestige: 1 } },
    ] }),
  });
  const state = await call(env, "/api/state", { token });
  const current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
  const results = await Promise.all([
    call(env, "/api/chapter-mission", { method: "POST", token, body: { id: current.id } }),
    call(env, "/api/chapter-mission", { method: "POST", token, body: { id: current.id } }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal(env.DB.rows.get(token).money, 1000 + current.reward.money);
  assert.equal(savedState(env, token).chapter.pending_mission_rewards.length, 0);
});

test("PR8: pay غير المعروف مرفوض قبل الخصم، والغياب وmoney وgems متوافقة", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  patch(env, token, { level: 31, money: 100000 }, { xp: xpFor(31), gems: 100 });
  let r = await call(env, "/api/upgrade",
    { method: "POST", token, body: { building: "casino", pay: "bitcoin" } });
  assert.equal(r.status, 400, r.text);
  assert.equal(r.data.code, "invalid_pay");
  assert.equal(env.DB.rows.get(token).money, 100000);
  assert.equal(savedState(env, token).buildings.casino, 1);

  r = await call(env, "/api/upgrade",
    { method: "POST", token, body: { building: "casino", pay: "money" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(savedState(env, token).buildings.casino, 2);
  r = await call(env, "/api/upgrade",
    { method: "POST", token, body: { building: "bank" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(savedState(env, token).buildings.bank, 2);
  r = await call(env, "/api/upgrade",
    { method: "POST", token, body: { building: "port", pay: "gems" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(savedState(env, token).buildings.port, 2);
});

test("PR8: تطبيع رقمي آمن مع حفظ الأصل التالف وعدم خفض مستوى إرثي", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  const buildings = { ...savedState(env, token).buildings,
    palace: 99, casino: 9.9, hospital: "bad", training_center: 4 };
  patch(env, token,
    { level: "bad", money: "bad", prestige: Infinity, heat: -5 },
    { xp: 123.9, gems: "bad", buildings, scenario: -2,
      counters: { dispatch_claims: "bad", char_missions_total: -4 },
      chapter: continuousChapter() });
  const state = await call(env, "/api/state", { token });
  assert.equal(state.status, 200, state.text);
  assert.equal(state.data.money, 0);
  assert.equal(state.data.gems, 0);
  assert.equal(state.data.prestige, 10);
  assert.equal(state.data.heat, 0);
  assert.equal(state.data.xp, 123);
  assert.ok(Number.isInteger(state.data.level) && state.data.level >= 1);
  const palace = state.data.buildings.find((b) => b.id === "palace");
  assert.equal(palace.level, 99, "المستوى الإرثي السليم لا يُخفَض صامتًا");
  assert.equal(palace.display_level, 99);
  assert.equal(palace.open, true);
  assert.equal(palace.development_eligible, false);
  assert.equal(palace.state_status, "open_max_level");
  assert.equal(palace.future, false);
  assert.equal(state.data.buildings.find((b) => b.id === "casino").level, 9);
  assert.equal(state.data.buildings.find((b) => b.id === "hospital").level, 1);
  const future = state.data.buildings.find((b) => b.id === "training_center");
  assert.equal(future.display_level, null);
  assert.equal(future.future, true);
  assert.ok(Number.isFinite(state.data.income_per_hour));
  const saved = savedState(env, token);
  assert.equal(saved.balance_quarantine.gems, "bad");
  assert.equal(saved.balance_quarantine.money, "bad");
  assert.equal(saved.counters.dispatch_claims, 0);
  assert.equal(saved.counters.char_missions_total, 0);
  assert.equal(saved.scenario, 0);
});

test("PR8: فك صور Base64 آمن ومفاتيح البروتوتايب لا تُقرأ", () => {
  assert.equal(embeddedUnitImage("toString"), null);
  assert.equal(embeddedUnitImage("__proto__"), null);
  assert.equal(embeddedLegacyAsset("constructor"), null);
  const bytes = embeddedUnitImage("unit-biker-riders.webp");
  assert.ok(bytes && bytes.length > 10000);
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), "RIFF");
  assert.equal(new TextDecoder().decode(bytes.subarray(8, 12)), "WEBP");
  const source = readFileSync(new URL("../src/unit-images.js", import.meta.url), "utf8");
  assert.match(source, /Object\.hasOwn\(UNIT_IMAGE_BASE64, fileName\)/);
  assert.match(source, /Object\.hasOwn\(LEGACY_ASSET_BASE64, fileName\)/);
  assert.match(source, /try \{[\s\S]*?atob\(encoded\)[\s\S]*?\} catch \{[\s\S]*?return null;/);
  assert.ok(source.indexOf("if (!isWebpBytes(bytes)) return null;") <
    source.indexOf("DECODED_IMAGE_CACHE.set(cacheKey, bytes);"),
  "لا تخزين في الكاش قبل التحقق من توقيع WebP");
});

test("PR8: حالة المبنى من الكتالوج الرسمي وnull آمن في الكود", () => {
  const source = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  assert.match(source, /function resolveBuilding\(input\)/);
  assert.match(source, /const building = resolveBuilding\(buildingInput\);/);
  assert.match(source, /if \(!building\) \{[\s\S]*?display_level: null/);
  assert.match(source, /future: !implemented/);
  assert.match(source, /display_level: open \? buildingLevel : null/);
});
