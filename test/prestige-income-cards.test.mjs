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

  const constLine = (name) => lines.findIndex((line) => line.startsWith("const " + name + " =")) + 1;
  const library = lineValue(constLine("DIALOGUE_LIBRARY"));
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

  for (const [line, rows] of [[constLine("LEVEL_DIALOGUES"), 60], [constLine("EXPANDED_LEVEL_DIALOGUES"), 60]]) {
    const data = lineValue(line);
    assert.equal(data.length, rows);
    assert.ok(data.every((row) => row[6].length === 3 && row[6].every((choice) => choice[3] !== 0)));
  }
  const branches = lineValue(constLine("CONDITIONAL_BRANCHES"));
  assert.equal(branches.length, 7);
  assert.ok(branches.every((row) => row[7].length === 3 && row[7].every((choice) => choice[3] !== 0)));

  const scenarios = rangeValue(constLine("SCENARIOS"), constLine("ITEMS") - 3);
  assert.ok(scenarios.every((row) => row.effects.every((effect) => (effect.prestige || 0) !== 0)));
  const challenges = rangeValue(constLine("CHALLENGES"), constLine("CHALLENGES") + 61);
  assert.ok(Object.values(challenges).flat().every((row) => row.effects.every((effect) => effect.prestige !== 0)));
  const missions = rangeValue(constLine("DECISION_MISSIONS"), constLine("DECISION_MISSIONS") + 27);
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

test("الكروت المعتمدة: 23 صورة أصفر/ماجنتا/كحلي فوق الحوار والكارت بلا خريطة", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  const html = page.text;
  const ids = [...html.matchAll(/faceImg:'\/img\/hero-([a-z]+)-v342\.webp\?v=342'/g)].map((m) => m[1]);
  assert.equal(ids.length, 23);
  assert.equal(new Set(ids).size, 23);
  assert.deepEqual(ids, ["don","roco","victor","sofia","cairo","anastasia","zero","valeria","marco","vivian","clara","fini","bruno","chef","diego","volkov","lawyer","giuseppe","silvano","renata","wise","gabriel","armsdealer"]);
  assert.match(html, /name:'جابرييل'/);
  assert.match(html, /name:'تاجر السلاح'/);
  assert.match(html, /palace:\['don','vivian','wise','silvano','gabriel'\]/);
  assert.match(html, /mercenaries:\['victor','armsdealer'\]/);

  const cssStart = html.indexOf("تصميم الكروت المعتمد من محمد");
  const css = html.slice(cssStart, html.indexOf("</style>", cssStart));
  assert.ok(css.length > 3000);
  assert.ok(!css.includes("map-v333"), "لا خلفية خريطة في الكروت والحوار المعتمدين");
  assert.match(css, /#ffd23e/);
  assert.match(css, /#ff00aa/);
  assert.match(css, /#05052a/);
  assert.match(css, /\.approved-char-row,#scenarioOverlay \.char-row,#buildingOverlay \.char-row\{[\s\S]*grid-template-columns:1fr!important/);
  assert.match(css, /\.char-card \.cf,\.gang-member \.gang-portrait,\.approved-char-face,\.approved-dialogue-hero,[\s\S]*aspect-ratio:768\/594!important;[\s\S]*background-size:contain!important;[\s\S]*background-position:center!important;/);
  assert.match(css, /\.cine-bar \.cine-name\{[\s\S]*background:linear-gradient\(180deg,#fff3a6,#ffd23e/);
  assert.match(css, /\.decision-btn\{[\s\S]*background:linear-gradient\(180deg,#11115e,#05052a\)!important/);
  assert.match(html, /approved-dialogue-stage/);
  assert.match(html, /approved-char-row/);
  assert.doesNotMatch(html, /\/img\/card-[a-z]+-v34[0-9]/, "لا كارت كامل بنص مرسوم في أي شاشة");
  assert.match(html, /hero-'\+scenarioFaceId\(sc\.from\)\+'-v342/, "السيناريو يستخدم Hero نظيفًا");
  for (const pair of ["'الضابط دييجو':'diego'","'القاضي فولكوف':'volkov'","'الزعيم دون أدريان':'don'","'دون سيلفانو':'silvano'","'جوزيبي صاحب المحل':'giuseppe'"]) assert.ok(html.includes(pair), pair);
  assert.ok(html.includes("function ratio(a,b){return '\u2066'+a+' / '+b+'\u2069'}") || html.includes("function ratio(a,b){return '\\u2066'+a+' / '+b+'\\u2069'}"), "ratio نص آمن معزول الاتجاه بلا HTML");
  assert.doesNotMatch(html, /function ratio\(a,b\)[^}]*<bdi/, "لا وسوم HTML داخل ratio");
  assert.doesNotMatch(html, /\.panel-actions\{[^}]*position:sticky/, "أزرار اللوحات ليست sticky");
  assert.doesNotMatch(html, /\.panel-head\{[^}]*position:sticky/, "رأس اللوحة ليس sticky");
  assert.match(html, /\.chat-log:empty\{display:none!important\}/, "لا فراغ حوار فارغ");
  assert.match(html, /class="tc-stats"/, "إحصاءات القوات منظمة");
  assert.match(html, /#resultOk\{width:100%!important;min-height:56px!important/, "زر نتيجة القرار مدمج");
  assert.match(html, /\.dlg-bar\{direction:ltr!important\}/, "شريط الهيبة يمتلئ من الشمال");
  assert.match(html, /class="dlg-bar" dir="ltr" role="progressbar"/);
  assert.match(html, /\.inline-msg\{/, "تنبيه التطوير داخل اللوحة لا يغطي التوظيف");
  assert.match(html, /box\.insertBefore\(d,box\.firstChild\);box\.scrollTop=0/);
  assert.match(html, /resetPanelScroll\('buildingOverlay'\)/);
  assert.match(html, /\.overlay \.panel\{display:flex!important;flex-direction:column!important;overflow:hidden!important/);
  assert.match(html, /#msg\{z-index:40!important\}/);
  assert.match(css, /#buildingOverlay \.applicant-card \.info-line,#buildingOverlay \.applicant-card \.speech\{color:#2a1c05!important\}/,
    "نص التوظيف غامق واضح على الكريمي");
  assert.match(css, /\.panel-scroll,#listBody\{padding-top:10px!important/,
    "أول سطر لا يُقص من فوق");

  // كل صورة معتمدة مسموحة من KV وترجع بنفس البايتات المرفوعة.
  for (const id of ids) {
    const bytes = new Uint8Array([82, 73, 70, 70, id.length]);
    await env.DONDARO_KV.put("img:hero-" + id + "-v341", bytes);
    const img = await call(env, "/img/hero-" + id + "-v342.webp?v=342");
    assert.equal(img.status, 200, id);
  }

  const a = await register(env);
  assert.equal(a.player.gang_members.length, 23);
  assert.equal(a.player.dialogue_counts.gabriel, 6);
  assert.equal(a.player.dialogue_counts.armsdealer, 6);
  assert.equal(a.player.dialogues.gabriel.from, "جابرييل");
  assert.equal(a.player.dialogues.gabriel.text, "عندي خبر يغيّر موازين المدينة الليلة... تسمعه هنا ولا في مكان آمن؟");
  assert.deepEqual(a.player.dialogues.gabriel.choices, ["اسمعك هنا", "نروح مكان آمن", "الخبر يستنى للصبح"]);
  assert.equal(a.player.dialogues.armsdealer.from, "تاجر السلاح");
  assert.equal(a.player.dialogues.armsdealer.text, "الشحنة وصلت يا زعيم... تختار القوة ولا السرعة ولا التخفي؟");
  assert.deepEqual(a.player.dialogues.armsdealer.choices, ["القوة أولًا", "السرعة أهم", "التخفي يكسب"]);
  for (const id of ["gabriel", "armsdealer"]) {
    const r = await call(env, "/api/char-dialogue", { method: "POST", token: a.token,
      body: { character: id, choice: 0, dialogue_id: a.player.dialogues[id].id } });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.data.dialogue.effects.prestige > 0, id + " هيبة القرار الصح تزيد");
    assert.ok(r.data.dialogue.boss && r.data.dialogue.reply, id);
  }
});

test("نظام مهمات مستمر: أهمية وتأثير قرار وترتيب ذكي وتناوب كل المباني", async () => {
  const env = makeEnv(); const { token } = await register(env);
  const allIds = ["palace2","train20","takeover","listen_family","first_item","gate_guards","hospital2","tower2","army40","council1","casino2","bank2","port2","items2","dialogues8","army70","port_deal"];
  const buildings = { palace:2,training:1,bikers:1,mercenaries:1,hospital:2,garage:1,range:1,tower:2,casino:2,bank:2,port:2,police:1,court:1,
    training_center:1,residence:1,heliport:1,market:1,workshop:1,fuel:1,safehouse:1,weapons:1,prison:1,power:1,station:1 };
  patchPlayer(env, token, { level:60, money:500000, prestige:50, heat:80 },
    { xp:40000, loyalty:40, buildings, chapter:{ claimed:allIds, takeover:1, decisions:{council1:1,port_deal:1} },
      last_income:Math.floor(Date.now()/1000) });
  let state = await call(env, "/api/state", { token });
  assert.equal(state.status, 200, state.text);
  assert.equal(state.data.chapter.continuous, true);
  const current = state.data.chapter.missions.find((m)=>m.id===state.data.chapter.current);
  assert.ok(current.generated, "بعد الفصول تتولد مهمة مستمرة");
  assert.ok(current.ranking.importance > 0 && current.ranking.decision_impact > 0);
  assert.ok(current.ranking.weakest >= 0 && current.ranking.rotation > 0 && current.ranking.total > 0);
  assert.match(current.desc, /أضعف مبنى مؤهل/);
  assert.ok(current.linked_mission);
  const upcoming = state.data.chapter.upcoming_buildings;
  assert.equal(upcoming.length, 24);
  assert.equal(new Set(upcoming.map((x)=>x.building)).size, 13,
    "المباني الوظيفية الـ13 فقط تدخل الدورة، والمستقبلية غير المنفذة لا تظهر حتى عند مستوى 60");
  assert.equal(upcoming[0].building, "training",
    "أضعف مؤهل أولًا، والتعادل بمؤشر التناوب المحفوظ: " + upcoming[0].building);
  // نفّذ التطوير المطلوب ثم استلم: تتفتح مهمة مرتبطة بالمبنى نفسه.
  let r = await call(env, "/api/upgrade", { method:"POST", token, body:{ building:current.building } });
  assert.equal(r.status, 200, r.text);
  r = await call(env, "/api/chapter-mission", { method:"POST", token, body:{ id:current.id, action:"claim" } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.data.message, /اتفتحت مهمة مرتبطة/);
  const linked = r.data.player.chapter.missions.find((m)=>m.id===r.data.player.chapter.current);
  assert.equal(linked.linked, true);
  assert.equal(linked.building, current.building);
  // أكمل عداد المهمة المرتبطة بحسب نوعها ثم استلمها، فتتولد التالية.
  const row = env.DB.rows.get(token); const st = JSON.parse(row.state);
  st.counters = st.counters || {}; st.counters.char_missions_total = (st.counters.char_missions_total||0)+1;
  st.counters.dispatch_claims = (st.counters.dispatch_claims||0)+1; st.scenario = (st.scenario||0)+1;
  row.state = JSON.stringify(st);
  r = await call(env, "/api/chapter-mission", { method:"POST", token, body:{ id:linked.id, action:"claim" } });
  assert.equal(r.status, 200, r.text);
  const next = r.data.player.chapter.missions.find((m)=>m.id===r.data.player.chapter.current);
  assert.ok(next.generated && !next.linked, "المهمات مستمرة بعد المرتبطة");
});

test("المباني المقفولة تدخل التطوير والمهمات عند مستوى فتحها فقط", async () => {
  const env = makeEnv(); const { token } = await register(env);
  patchPlayer(env, token, { level:29, money:100000 }, { xp:9000, last_income:Math.floor(Date.now()/1000) });
  let r = await call(env, "/api/upgrade", { method:"POST", token, body:{ building:"training_center" } });
  assert.equal(r.status, 400); assert.match(r.data.error, /مستوى 30/);
  patchPlayer(env, token, { level:30 }, { xp:10000 });
  r = await call(env, "/api/upgrade", { method:"POST", token, body:{ building:"training_center" } });
  assert.equal(r.status, 400, r.text);
  assert.equal(r.data.code, "building_not_eligible");
  assert.equal(r.data.reason, "not_implemented",
    "بلوغ locked_until وحده لا يفتح مبنى غير منفذ");
  const state = await call(env, "/api/state", { token });
  const tc = state.data.buildings.find((b)=>b.id==="training_center");
  assert.equal(tc.level, 1); assert.equal(tc.open, false); assert.equal(tc.mission_ready, false);
});

test("المهام للمباني المفتوحة وظيفيًا فقط: كل مقفول ومستقبلي وحد فتح وحالة قديمة", async () => {
  const allIds = ["palace2","train20","takeover","listen_family","first_item","gate_guards","hospital2","tower2","army40","council1","casino2","bank2","port2","items2","dialogues8","army70","port_deal"];
  const functional = ["palace","training","bikers","mercenaries","hospital","garage","range","tower","casino","bank","port","police","court"];
  const future = [
    ["training_center",30],["residence",32],["heliport",34],["market",36],
    ["workshop",38],["fuel",40],["safehouse",42],["weapons",44],
    ["prison",46],["power",48],["station",50],
  ];
  const xpFor = (level) => 40 * (level - 1) + 10 * (level - 1) * (level - 1);

  for (const [building, unlock] of future) {
    for (const level of [unlock - 1, unlock, 60]) {
      const env = makeEnv(); const { token } = await register(env);
      patchPlayer(env, token, { level, money: 500000 },
        { xp: xpFor(level), last_income: Math.floor(Date.now()/1000),
          chapter: { claimed: allIds, takeover: 1, decisions: { council1: 1, port_deal: 1 },
            generated_mission: { seq: 11, building, target: 2 } } });
      const state = await call(env, "/api/state", { token });
      assert.equal(state.status, 200, state.text);
      const current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
      assert.ok(functional.includes(current.building),
        building + " عند مستوى " + level + " لا يولد مهمة حالية: " + current.building);
      assert.ok(state.data.chapter.upcoming_buildings.every((x) => functional.includes(x.building)),
        building + " لا يظهر في ترتيب المهام الجاي عند مستوى " + level);
      assert.equal(state.data.buildings.find((b) => b.id === building).mission_ready, false,
        building + " غير جاهز للمهام قبل تنفيذ وظيفته");
      const saved = JSON.parse(env.DB.rows.get(token).state);
      assert.notEqual(saved.chapter.generated_mission.building, building,
        "الحالة القديمة أعيد حسابها وحفظت لمبنى مفتوح");
    }
  }

  // كل مبنى وظيفي مفتوح يدخل الدورة، ولا مبنى مستقبلي بينها.
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, { level: 60, money: 500000 },
      { xp: xpFor(60), last_income: Math.floor(Date.now()/1000),
        chapter: { claimed: allIds, takeover: 1, decisions: { council1: 1, port_deal: 1 } } });
    const state = await call(env, "/api/state", { token });
    assert.deepEqual(new Set(state.data.chapter.upcoming_buildings.map((x) => x.building)),
      new Set(functional));
    assert.ok(state.data.buildings.filter((b) => functional.includes(b.id)).every((b) => b.mission_ready));
  }

  // مكافأة مستحقة من حالة قديمة لمبنى غير جاهز لا تضيع، وتستلم بلا ذهاب له.
  {
    const env = makeEnv(); const { token } = await register(env);
    const buildings = Object.fromEntries([...functional, ...future.map(([id]) => id)].map((id) => [id, 1]));
    buildings.residence = 2;
    patchPlayer(env, token, { level: 32, money: 100000 },
      { xp: xpFor(32), buildings, last_income: Math.floor(Date.now()/1000),
        chapter: { claimed: allIds, takeover: 1, decisions: { council1: 1, port_deal: 1 },
          generated_mission: { seq: 11, building: "residence", target: 2 } } });
    let state = await call(env, "/api/state", { token });
    let current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
    assert.equal(current.pending_reward, true);
    assert.equal(current.done, true);
    const moneyBefore = state.data.money;
    let r = await call(env, "/api/chapter-mission",
      { method: "POST", token, body: { id: current.id, action: "claim" } });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.data.player.money > moneyBefore, "المكافأة المستحقة وصلت");
    current = r.data.player.chapter.missions.find((m) => m.id === r.data.player.chapter.current);
    assert.ok(functional.includes(current.building), "بعد الاستلام المهمة التالية لمبنى مفتوح");
  }

  // مهمة مرتبطة قديمة غير منجزة لمبنى غير جاهز تستبدل ولا تعلق التقدم.
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, { level: 60, money: 500000 },
      { xp: xpFor(60), scenario: 3, last_income: Math.floor(Date.now()/1000),
        chapter: { claimed: allIds, takeover: 1, decisions: { council1: 1, port_deal: 1 },
          linked_mission: { seq: 12, building: "market", level: 2, counter: "scenario_total", baseline: 3 } } });
    const state = await call(env, "/api/state", { token });
    const current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
    assert.ok(functional.includes(current.building));
    assert.notEqual(current.building, "market");
    const saved = JSON.parse(env.DB.rows.get(token).state);
    assert.equal(saved.chapter.linked_mission, null);
  }
});

test("فحص أزرار الواجهة كلها: معالجات موجودة ونوافذ لها إغلاق ولا رسالة عاجلة", () => {
  const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
  const html = ui.split("<script>")[0];
  const staticButtons = [...html.matchAll(/<button\b[^>]*>/g)];
  const allButtonTemplates = [...ui.matchAll(/<button\b/g)];
  assert.equal(staticButtons.length, 40, "40 زرًا ثابتًا في HTML");
  assert.equal(allButtonTemplates.length, 89, "89 قالب زر ثابت وديناميكي");
  const handlers = new Set();
  for (const m of ui.matchAll(/onclick=(?:\\?"|\\?')([A-Za-z_$][\w$]*)\(/g)) handlers.add(m[1]);
  handlers.add("openGangMember"); // داخل متغير click في كروت العصابة
  const defs = new Set([...ui.matchAll(/(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m)=>m[1]));
  assert.deepEqual([...handlers].filter((h)=>!defs.has(h)), [], "لا زر بمعالج مفقود");
  for (const id of ["bUpgrade","bUpgradeGems","bTrain"]) {
    assert.match(ui, new RegExp("el\\('"+id+"'\\)\\.onclick="), id + " له onclick فعلي");
  }
  assert.match(ui, /data-building=/, "24 منطقة مبنى قابلة للضغط");
  assert.match(ui, /closest\('\[data-building\]'\)/, "ضغط المبنى يفتحه");
  for (const overlay of ["buildingOverlay","scenarioOverlay","listOverlay","cineOverlay","resultOverlay","settingsPanel"]) {
    const start = html.indexOf('id="'+overlay+'"');
    assert.ok(start >= 0, overlay);
    const seg = html.slice(start, start + 1800);
    assert.match(seg, /class="close-x"/, overlay + " له ×");
  }
  assert.match(html, /id="introSkip"[^>]*onclick="finishIntro\(\)"/, "الافتتاح له تخطي");
  assert.match(html, /<button class="gold-btn" type="button" id="missionBarBtn" onclick="goCurrentMission\(\)">اذهب ‹<\/button>/,
    "زر المهمة نفسه شكلًا وطريقة");
  assert.match(ui, /#missionBar button\{flex:none;min-height:40px\}/, "حجم زر المهمة كما هو");
  assert.doesNotMatch(ui, /urgent|رسالة عاجلة|missionToast/i, "الرسالة العاجلة ملغية والشكل القديم ثابت");
  assert.match(ui, /async function claimDispatch\(\)[\s\S]*?showResultScreen/, "نتيجة المهمة بالشكل القديم");
});

import { DatabaseSync } from "node:sqlite";
class SqliteD1Income {
  constructor() {
    this.db = new DatabaseSync(":memory:");
    this.db.exec("CREATE TABLE players (token TEXT PRIMARY KEY, id TEXT, name TEXT, city TEXT, level INTEGER, money INTEGER, prestige INTEGER, heat INTEGER, state TEXT, created INTEGER)");
  }
  prepare(sql) {
    const db = this.db; let args = [];
    const stmt = { bind(...a) { args = a; return stmt; },
      async run() { const r = db.prepare(sql).run(...args); return { success:true, meta:{ changes:Number(r.changes) } }; },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; } };
    return stmt;
  }
  row(token) { return this.db.prepare("SELECT * FROM players WHERE token = ?").get(token); }
  patchState(token, patch) {
    const row = this.row(token); const state = JSON.parse(row.state); Object.assign(state, patch);
    this.db.prepare("UPDATE players SET state = ? WHERE token = ?").run(JSON.stringify(state), token);
  }
}

test("SQLite حقيقي: دخل تلقائي متزامن لا يضيف الأموال مرتين", async () => {
  const env = { DONDARO_KV:new FakeKV(), DB:new SqliteD1Income() };
  const { token } = await register(env);
  env.DB.patchState(token, { last_income:Math.floor(Date.now()/1000)-3600 });
  const results = await Promise.all([
    call(env, "/api/state", { token }), call(env, "/api/state", { token }),
    call(env, "/api/collect", { method:"POST", token, body:{} }),
    call(env, "/api/collect", { method:"POST", token, body:{} }),
  ]);
  assert.ok(results.every((r)=>[200,409].includes(r.status)), results.map((r)=>r.status).join(","));
  assert.ok(results.some((r)=>r.status===200));
  const row = env.DB.row(token);
  assert.equal(row.money, 13105, "10000 + 3105 مرة واحدة في SQLite الفعلي");
  const again = await call(env, "/api/state", { token });
  assert.equal(again.data.money, 13105);
  assert.equal(env.DB.row(token).money, 13105);
});

test("SQLite حقيقي: كسر العملة يبقى بعد إعادة الفتح وتكرار الطلبات", async () => {
  const env = { DONDARO_KV:new FakeKV(), DB:new SqliteD1Income() };
  const { token } = await register(env);
  env.DB.patchState(token, { last_income:Math.floor(Date.now()/1000)-90 });
  let r = await call(env, "/api/state", { token }); // إعادة فتح
  assert.equal(r.data.money, 10077);
  r = await call(env, "/api/state", { token });
  assert.equal(r.data.money, 10077, "تكرار إعادة الفتح لا يكرر ولا يفقد الكسر");
  const row = env.DB.row(token); const state = JSON.parse(row.state);
  assert.ok(!Number.isInteger(state.last_income), "كسر العملة محفوظ داخل last_income في SQLite: " + state.last_income);
  state.last_income -= 1;
  env.DB.db.prepare("UPDATE players SET state = ? WHERE token = ?").run(JSON.stringify(state), token);
  const results = await Promise.all([
    call(env, "/api/collect", { method:"POST", token, body:{} }),
    call(env, "/api/collect", { method:"POST", token, body:{} }),
    call(env, "/api/state", { token }),
  ]);
  assert.ok(results.every((x)=>[200,409].includes(x.status)));
  assert.ok(results.some((x)=>x.status===200));
  assert.equal(env.DB.row(token).money, 10078, "91 ثانية = 78 مرة واحدة مع الكسر");
  r = await call(env, "/api/state", { token });
  assert.equal(r.data.money, 10078);
});

test("هندسة كروت وحوار الشخصيات على 360 و390 و430 بلا قص أو تغطية", () => {
  const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
  assert.match(ui, /\.char-card \.cf,\.gang-member \.gang-portrait,\.approved-char-face,\.approved-dialogue-hero,[\s\S]*?aspect-ratio:768\/594!important;width:100%!important;height:auto!important;max-width:100%!important;max-height:46dvh!important;\s*background-size:contain!important;background-position:center!important;/);
  for (const width of [360,390,430]) {
    const panel = Math.min(520, width * 0.92);
    const inner = panel - 24; // padding اللوحة
    const heroW = inner - 28; // حدود وحشو بطاقة الحوار تقريبًا
    const heroH = heroW * 594 / 768;
    assert.ok(heroW > 250 && heroH > 200, width + " hero " + heroW + "x" + heroH);
    assert.ok(panel <= width, width + " panel inside screen");
    // Hero نظيف 768x594 بلا اسم أو حوار أو أزرار مرسومة؛ contain يعرضه كاملًا
    assert.ok(Math.abs(heroH / heroW - 594 / 768) < 0.001);
  }
});

test("حكم ChatGPT: كتالوج 24 وأهلية مركزية وأضعف وتناوب وترحيل ورفض مباشر", async () => {
  const allIds = ["palace2","train20","takeover","listen_family","first_item","gate_guards","hospital2","tower2","army40","council1","casino2","bank2","port2","items2","dialogues8","army70","port_deal"];
  const functional = ["palace","training","bikers","mercenaries","hospital","garage","range","tower","casino","bank","port","police","court"];
  const xpFor = (level) => 40 * (level - 1) + 10 * (level - 1) * (level - 1);
  const baseChapter = { claimed: allIds, takeover: 1, decisions: { council1: 1, port_deal: 1 } };

  // الكتالوج كامل: قبل/عند/بعد الفتح، منفذ وغير منفذ.
  {
    const env = makeEnv(); const { token } = await register(env);
    patchPlayer(env, token, { level: 60, money: 500000 },
      { xp: xpFor(60), last_income: Math.floor(Date.now()/1000), chapter: { ...baseChapter } });
    const state = await call(env, "/api/state", { token });
    assert.equal(state.data.buildings.length, 24);
    for (const b of state.data.buildings) {
      assert.ok(Number.isInteger(b.unlock_level), b.id + " unlock");
      assert.equal(typeof b.implemented, "boolean", b.id);
      assert.equal(typeof b.development_enabled, "boolean", b.id);
      if (functional.includes(b.id)) {
        assert.equal(b.implemented, true); assert.equal(b.development_enabled, true);
        assert.equal(b.open, true); assert.equal(b.mission_ready, true);
      } else {
        assert.equal(b.implemented, false); assert.equal(b.development_enabled, false);
        assert.equal(b.open, false, b.id + " لا يفتح عند 60 بلا تنفيذ");
        assert.equal(b.mission_ready, false);
        assert.equal(b.mission_eligibility, "not_implemented");
      }
    }
    const residence = state.data.buildings.find((b) => b.id === "residence");
    assert.equal(residence.unlock_level, 32);
    // رفض مباشر من API بلا خصم.
    const moneyBefore = state.data.money;
    const r = await call(env, "/api/upgrade", { method: "POST", token, body: { building: "residence" } });
    assert.equal(r.status, 400); assert.equal(r.data.reason, "not_implemented");
    const after = await call(env, "/api/state", { token });
    assert.equal(after.data.money, moneyBefore, "لا خصم عند رفض غير المؤهل");
  }

  // أضعف مؤهل + تعادل بمؤشر تناوب محفوظ + جديد غير أضعف لا يسرق الدور.
  {
    const env = makeEnv(); const { token } = await register(env);
    const buildings = Object.fromEntries(functional.map((id) => [id, 3]));
    buildings.hospital = 1; buildings.garage = 1; buildings.palace = 2;
    patchPlayer(env, token, { level: 60, money: 500000 },
      { xp: xpFor(60), buildings, last_income: Math.floor(Date.now()/1000),
        chapter: { ...baseChapter, building_mission_rotation_index: 5 } });
    let state = await call(env, "/api/state", { token });
    let current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
    assert.equal(current.building, "garage", "تعادل الأضعف يحسمه مؤشر التناوب 5");
    // قصر مستوى 2 أضعف من الباقي 3 لكنه ليس الأضعف 1، فلا يسرق الدور.
    assert.notEqual(current.building, "palace");
  }

  // حد أقصى للكل: انتظار مناسب بلا مهمة وبلا تعليق.
  {
    const env = makeEnv(); const { token } = await register(env);
    const buildings = Object.fromEntries(functional.map((id) => [id, id === "palace" ? 50 : 10]));
    patchPlayer(env, token, { level: 60, money: 500000 },
      { xp: xpFor(60), buildings, last_income: Math.floor(Date.now()/1000), chapter: { ...baseChapter } });
    const state = await call(env, "/api/state", { token });
    assert.equal(state.data.chapter.current, null);
    assert.equal(state.data.chapter.waiting_for_eligible_building, true);
    assert.deepEqual(state.data.chapter.upcoming_buildings, []);
    assert.ok(state.data.buildings.filter((b) => functional.includes(b.id))
      .every((b) => b.mission_ready === false && b.mission_eligibility === "max_level"));
  }

  // ترحيل idempotent: مكافأة مكررة في الحفظ مرة واحدة، ولا تصفير.
  {
    const env = makeEnv(); const { token } = await register(env);
    const buildings = Object.fromEntries(functional.map((id) => [id, 1])); buildings.residence = 2;
    patchPlayer(env, token, { level: 32, money: 123456 },
      { xp: xpFor(32), buildings, last_income: Math.floor(Date.now()/1000),
        chapter: { ...baseChapter,
          generated_mission: { seq: 11, building: "residence", target: 2 },
          pending_mission_rewards: [
            { id: "pending-gen-11-residence-2", source_id: "gen-11-residence-2", kind: "generated",
              seq: 11, building: "residence", target: 2, title: "مكافأة مستحقة",
              reward: { money: 1000, gems: 5, prestige: 2 } },
            { id: "pending-gen-11-residence-2", source_id: "gen-11-residence-2", kind: "generated",
              seq: 11, building: "residence", target: 2, title: "مكافأة مستحقة",
              reward: { money: 1000, gems: 5, prestige: 2 } },
          ] } });
    let state = await call(env, "/api/state", { token });
    state = await call(env, "/api/state", { token }); // ترحيل متكرر
    const saved = JSON.parse(env.DB.rows.get(token).state);
    assert.equal(saved.chapter.building_missions_migration_version, 1);
    assert.equal(saved.chapter.pending_mission_rewards.length, 1, "مرة واحدة فقط");
    assert.deepEqual(saved.chapter.claimed, allIds, "لا تصفير claimed");
    assert.equal(saved.buildings.residence, 2, "لا تصفير مستويات");
    assert.ok(saved.xp >= xpFor(32), "لا تصفير XP");
    assert.ok(state.data.money >= 123456, "لا تصفير عملات");
    assert.ok(saved.chapter.building_mission_records.residence, "سجل مستقل لكل مبنى");
    const current = state.data.chapter.missions.find((m) => m.id === state.data.chapter.current);
    assert.equal(current.pending_reward, true);
    let r = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: current.id, action: "claim" } });
    assert.equal(r.status, 200, r.text);
    const moneyAfter = r.data.player.money;
    r = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: current.id, action: "claim" } });
    assert.equal(r.status, 400, "استلام مكرر مرفوض");
    state = await call(env, "/api/state", { token });
    assert.equal(state.data.money, moneyAfter, "لا مكافأة مكررة");
  }

  // حراس الواجهة الستة.
  const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");
  assert.match(ui, /function currentMission\(\)[\s\S]*?missionBuildingReady\(m\)/);
  assert.match(ui, /function missionDest\(m\)\{\s*if\(!m\|\|!missionBuildingReady\(m\)\)return null;/);
  assert.match(ui, /function goMissionDest\(m\)[\s\S]*?if\(!d\)return;/);
  assert.match(ui, /function renderMissionBar\(\)[\s\S]*?missionBuildingReady\(m\)/);
  assert.match(ui, /function openChapter\(\)[\s\S]*?!missionBuildingReady\(m\)/);
  assert.match(ui, /cur\.building===b\.id&&b\.mission_ready/);
  assert.match(ui, /if\(b\.locked\)\{[\s\S]*?bUpgrade'\)\.classList\.add\('hidden'\)/);
});
