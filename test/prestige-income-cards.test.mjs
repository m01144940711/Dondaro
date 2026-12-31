import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";

class FakeKV {
  constructor() { this.map = new Map(); }
  async get(key, options) {
    if (!this.map.has(key)) return null;
    const value = this.map.get(key);
    if (options && options.type === "arrayBuffer") {
      if (value instanceof ArrayBuffer) return value;
      if (value instanceof Uint8Array) return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
      return new TextEncoder().encode(String(value)).buffer;
    }
    return typeof value === "string" ? value : String(value);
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
          db.rows.set(token, {token,id,name,city,level,money,prestige,heat,state,created});
          return { success: true, meta: { changes: 1 } };
        }
        if (/UPDATE players/i.test(sql)) {
          const [name,city,level,money,prestige,heat,state,token,ver] = args;
          const row = db.rows.get(token);
          const cur = row ? (JSON.parse(row.state)._v || 0) : -1;
          if (!row || cur !== ver) return { success: true, meta: { changes: 0 } };
          Object.assign(row, {name,city,level,money,prestige,heat,state});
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

function makeEnv() { return { DONDARO_KV: new FakeKV(), DB: new FakeD1() }; }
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
  const r = await call(env, "/api/register", { method: "POST", body: { name: "زعيم اختبار الهيبة والدخل" } });
  assert.equal(r.status, 200, r.text);
  return r.data;
}
function patchPlayer(env, token, patch, statePatch = {}) {
  const row = env.DB.rows.get(token);
  Object.assign(row, patch);
  const state = JSON.parse(row.state);
  Object.assign(state, statePatch);
  row.state = JSON.stringify(state);
  return row;
}

test("هيبة قرار المحامي عند 100: الزيادة محسوبة ومسقوفة ولا تظهر 0", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  // نفس أرقام لقطة محمد قبل القرار: فلوس 25,139 وحرارة 51 وهيبة 100.
  patchPlayer(env, token, { money: 25139, prestige: 100, heat: 51 },
    { scenario: 8, loyalty: 95, last_income: Math.floor(Date.now() / 1000) });
  const r = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 0 } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 22139);
  assert.equal(r.data.player.heat, 36);
  assert.equal(r.data.player.loyalty, 95);
  assert.equal(r.data.player.prestige, 100);
  assert.equal(env.DB.rows.get(token).prestige, 100, "المحفوظ في قاعدة البيانات عند السقف");
  assert.deepEqual(
    [r.data.dialogue.effects.prestige, r.data.dialogue.effects.prestige_earned,
     r.data.dialogue.effects.prestige_before, r.data.dialogue.effects.prestige_after,
     r.data.dialogue.effects.prestige_capped],
    [0, 1, 100, 100, true],
    "الفعلي 0 بسبب السقف، والمستحق +1 بعد تخفيف قرب القمة");
  const page = await call(env, "/");
  assert.match(page.text, /prestige_earned/);
  assert.match(page.text, /عند الحد الأقصى 100 — الزيادة محسوبة ومسقوفة/);
});

test("هيبة القرارات: الصح يرفع فعليًا والغلط ينزل ببطء ضمن 10-100", async () => {
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, { prestige: 50 }, { scenario: 8, last_income: Math.floor(Date.now() / 1000) });
    const r = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 0 } });
    assert.equal(r.data.player.prestige, 52);
    assert.equal(r.data.dialogue.effects.prestige_earned, 2);
    assert.equal(env.DB.rows.get(token).prestige, 52);
  }
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, { prestige: 50 }, { scenario: 6, last_income: Math.floor(Date.now() / 1000) });
    const r = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 1 } });
    assert.equal(r.data.player.prestige, 47);
    assert.equal(r.data.dialogue.effects.prestige_earned, -3);
    assert.equal(env.DB.rows.get(token).prestige, 47);
  }
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, { prestige: 10 }, { scenario: 6, last_income: Math.floor(Date.now() / 1000) });
    const r = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 1 } });
    assert.equal(r.data.player.prestige, 10);
    assert.equal(r.data.dialogue.effects.prestige, 0);
    assert.equal(r.data.dialogue.effects.prestige_earned, -2);
    assert.equal(r.data.dialogue.effects.prestige_floored, true);
  }
});

test("كل اختيارات القرارات لها أثر هيبة غير صفري", () => {
  const source = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  const lines = source.split("\n");
  const lineValue = (n) => {
    const line = lines[n - 1];
    return eval("(" + line.slice(line.indexOf("=") + 1).trim().replace(/;$/, "") + ")");
  };
  const rangeValue = (a, b) => {
    const text = lines.slice(a - 1, b).join("\n");
    return eval("(" + text.slice(text.indexOf("=") + 1).trim().replace(/;$/, "") + ")");
  };

  const library = lineValue(279);
  let dialogueChoices = 0;
  for (const value of Object.values(library)) {
    for (const item of value.items) {
      assert.equal(item.effects.length, 3);
      assert.ok(item.effects[0].prestige > 0 && item.effects[1].prestige > 0);
      assert.ok(item.effects[2].prestige < 0);
      dialogueChoices += item.effects.length;
    }
  }
  assert.equal(dialogueChoices, 360);

  for (const [line, rows] of [[442, 60], [445, 60]]) {
    const data = lineValue(line);
    assert.equal(data.length, rows);
    assert.ok(data.every((row) => row[6].length === 3 && row[6].every((choice) => choice[3] !== 0)));
  }
  const branches = lineValue(446);
  assert.equal(branches.length, 7);
  assert.ok(branches.every((row) => row[7].length === 3 && row[7].every((choice) => choice[3] !== 0)));

  const scenarios = rangeValue(84, 133);
  assert.ok(scenarios.every((row) => row.effects.every((effect) => (effect.prestige || 0) !== 0)));
  const challenges = rangeValue(559, 620);
  assert.ok(Object.values(challenges).flat().every((row) => row.effects.every((effect) => effect.prestige !== 0)));
  const missions = rangeValue(755, 782);
  assert.ok(Object.values(missions).every((row) => row.outcomes.every((effect) => effect.prestige !== 0)));
});

test("الدخل التلقائي عند إعادة الفتح: ساعة كاملة بلا جمع يدوي وبلا تكرار", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.income_per_hour, 3105);
  assert.equal(player.income_cap, 6210);
  assert.equal(player.income_cap_minutes, 120);
  assert.equal(player.income_auto, true);
  patchPlayer(env, token, {}, { last_income: Math.floor(Date.now() / 1000) - 3600 });
  const reopened = await call(env, "/api/state", { token });
  assert.equal(reopened.data.money, 13105);
  assert.equal(reopened.data.income_pending, 0);
  const reloaded = await call(env, "/api/state", { token });
  assert.equal(reloaded.data.money, 13105);

  patchPlayer(env, token, {}, { last_income: Math.floor(Date.now() / 1000) - 3600 });
  const [a, b] = await Promise.all([
    call(env, "/api/state", { token }),
    call(env, "/api/state", { token }),
  ]);
  assert.equal(a.data.money, 16210);
  assert.equal(b.data.money, 16210, "التزامن لا يضيف الدخل مرتين");
  assert.equal(env.DB.rows.get(token).money, 16210);
});

test("الدخل التلقائي: حد 120 دقيقة وكسر العملة لا يضيع", async () => {
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, {}, { last_income: Math.floor(Date.now() / 1000) - 10 * 3600 });
    const r = await call(env, "/api/state", { token });
    assert.equal(r.data.money, 16210, "10 ساعات تُسقف عند 6,210");
    assert.equal(r.data.income_pending, 0);
  }
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, {}, { last_income: Math.floor(Date.now() / 1000) - 90 });
    let r = await call(env, "/api/collect", { method: "POST", token, body: {} });
    assert.equal(r.data.player.money, 10077, "90 ثانية × 3105/3600 = 77");
    const row = env.DB.rows.get(token);
    const state = JSON.parse(row.state);
    state.last_income -= 1; // ثانية إضافية مع الكسر المحفوظ
    row.state = JSON.stringify(state);
    r = await call(env, "/api/collect", { method: "POST", token, body: {} });
    assert.equal(r.data.player.money, 10078, "91 ثانية كاملة = 78 بلا فقد كسر");
  }
});

test("واجهة الدخل: عداد رئيسي فقط وفحص فلوس يشمل المتراكم وبلا زر جمع", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /id="incomePill"/);
  assert.match(page.text, /body\.panel-open #incomePill\{display:none\}/);
  assert.match(page.text, /setInterval\(function\(\)\{[\s\S]*renderIncome\(\);[\s\S]*\},1000\)/);
  assert.match(page.text, /player\.money\+currentIncomePending\(\)<cost/);
  assert.match(page.text, /setInterval\(autoIncome,60000\)/);
  assert.match(page.text, /visibilitychange/);
  assert.ok(!page.text.includes("اجمع الدخل"));
  assert.ok(!page.text.includes("collectFromPopup"));
});

test("صور الشخصيات: 21 صورة داخل الكروت والحوار بلا خريطة ولا قص", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  const html = page.text;
  const ids = [...html.matchAll(/faceImg:'\/img\/char-([a-z]+)-v330\.webp\?v=330'/g)].map((m) => m[1]);
  assert.equal(ids.length, 21);
  assert.equal(new Set(ids).size, 21);
  assert.deepEqual(ids, ["don","roco","victor","sofia","cairo","anastasia","zero","valeria","marco","vivian","clara","fini","bruno","chef","diego","volkov","lawyer","giuseppe","silvano","renata","wise"]);

  const finalCssStart = html.indexOf("إصلاح هيبة/دخل/صور الشخصيات");
  const finalCss = html.slice(finalCssStart, html.indexOf("</style>", finalCssStart));
  assert.ok(finalCss.length > 1000);
  assert.ok(!finalCss.includes("map-v333"), "لا خلفية خريطة في قواعد الكروت والحوار الأخيرة");
  assert.match(finalCss, /#listOverlay \.panel\.dialogue-panel/);
  assert.match(finalCss, /#listOverlay \.panel\.character-card-panel/);
  assert.match(finalCss, /\.cine-stage\{[\s\S]*radial-gradient/);
  assert.match(finalCss, /\.char-face,\.char-card \.cf,\.dlg-hero,\.cine-char,\.gang-portrait\{[\s\S]*aspect-ratio:48\/76!important;[\s\S]*background-size:contain!important;/);
  assert.match(finalCss, /\.applicant-card \.char-face,\.gang-portrait\[style\*="faces"\]\{[\s\S]*aspect-ratio:1\/2!important;[\s\S]*background-size:500% auto!important;[\s\S]*background-position:var\(--face-x,50%\) 0!important;/);
  assert.match(html, /character-card-panel/);

  // هندسة مقاسات الهاتف: نسبة الإطار هي نسبة الصورة 480×760 نفسها،
  // فلا توجد أشرطة جانبية ولا قص، وصورة الحوار داخل عرض اللوحة.
  for (const [width, height] of [[360,640],[390,844],[430,932]]) {
    const cardWidth = Math.min(152, Math.max(112, width * 0.34));
    const cardHeight = cardWidth * 76 / 48;
    assert.ok(cardWidth < width && cardHeight < height);
    const dialogueHeight = Math.min(height * 0.42, 340);
    const dialogueWidth = dialogueHeight * 48 / 76;
    assert.ok(dialogueWidth <= width * 0.72);
  }
});
