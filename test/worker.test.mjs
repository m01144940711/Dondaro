import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

// KV وهمي في الذاكرة (Map) بنفس واجهة Cloudflare KV المستخدمة في الـWorker:
// get(key) -> string|null، get(key,{type:"arrayBuffer"}) -> ArrayBuffer|null،
// put(key, string|ArrayBuffer|Uint8Array).
class FakeKV {
  constructor() {
    this.map = new Map();
  }
  async get(key, options) {
    if (!this.map.has(key)) return null;
    const value = this.map.get(key);
    if (options && options.type === "arrayBuffer") {
      if (value instanceof ArrayBuffer) return value;
      if (value instanceof Uint8Array) {
        return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
      }
      return new TextEncoder().encode(String(value)).buffer;
    }
    if (typeof value === "string") return value;
    if (value instanceof ArrayBuffer) return new TextDecoder().decode(value);
    if (value instanceof Uint8Array) return new TextDecoder().decode(value);
    return String(value);
  }
  async put(key, value) {
    this.map.set(key, value);
  }
}


// D1 وهمي في الذاكرة بنفس الواجهة المستخدمة: prepare(sql).bind(...).run()/first()/all()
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
        return { success: true };
      },
      async first() { return db.rows.get(args[0]) || null; },
      async all() {
        const limit = args[0] || 20;
        const results = [...db.rows.values()]
          .sort((a,b)=>b.prestige-a.prestige || b.level-a.level)
          .slice(0,limit)
          .map(r=>({name:r.name,city:r.city,level:r.level,prestige:r.prestige}));
        return { results };
      },
    };
    return stmt;
  }
}

function makeEnv() {
  return { DONDARO_KV: new FakeKV(), DB: new FakeD1() };
}

async function call(env, path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await worker.fetch(
    new Request("http://localhost" + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env
  );
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { res, status: res.status, data, text };
}

async function register(env, name = "الزعيم التجريبي", city = "نابولي") {
  const r = await call(env, "/api/register", { method: "POST", body: { name, city } });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.data.token && r.data.token.length >= 32, "token عشوائي طويل");
  return r.data;
}

test("health يرد ok ومع التخزين، وmissing من غير binding", async () => {
  const env = makeEnv();
  const ok = await call(env, "/api/health");
  assert.equal(ok.status, 200);
  assert.equal(ok.data.ok, true);
  assert.equal(ok.data.game, "DONDARO");
  assert.equal(ok.data.storage, "ok");

  const missing = await call({}, "/api/health");
  assert.equal(missing.status, 200);
  assert.equal(missing.data.storage, "missing");

  const reg = await call({}, "/api/register", { method: "POST", body: { name: "س", city: "نابولي" } });
  assert.equal(reg.status, 500);
  assert.match(reg.data.error, /التخزين غير مربوط/);
});

test("register: بداية مستوى 1 و10000 فلوس و10 هيبة و24 مبنى مستوى 1", async () => {
  const env = makeEnv();
  const { player } = await register(env, "دون تجريبي", "شيكاغو");
  assert.equal(player.name, "دون تجريبي");
  assert.equal(player.city, "فيرونا نوار"); /* مدينة واحدة: اختيار قديم يُتجاهل */
  assert.equal(player.level, 1);
  assert.equal(player.money, 10000);
  assert.equal(player.prestige, 10);
  assert.equal(player.heat, 0);
  assert.equal(player.buildings.length, 24);
  assert.ok(player.buildings.every((b) => b.level === 1));
  assert.ok(player.buildings.every((b) => b.open ? b.upgrade_cost === 500 : b.upgrade_cost === null));
  assert.equal(player.alliances_unlocked, false);
  assert.equal(player.max_level, 60);
  // نتيجة السيناريو مبهمة قبل القرار: اختيارات بس، من غير أي نتيجة.
  assert.equal(player.scenario.id, 1);
  assert.deepEqual(player.scenario.choices, ["نبدأ من الزقاق", "ندور على الأقوى"]);
  assert.ok(!("result" in player.scenario) && !("outcome" in player.scenario));

  const legacyCity = await call(env, "/api/register", { method: "POST", body: { name: "س", city: "مدينة وهمية" } });
  assert.equal(legacyCity.status, 200); /* عميل قديم: city تُتجاهل ولا ترفض التسجيل */
  assert.equal(legacyCity.data.player.city, "فيرونا نوار");
});

test("state بالتوكن، ورفض من غير توكن أو بتوكن غلط", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);

  const state = await call(env, "/api/state", { token });
  assert.equal(state.status, 200);
  assert.equal(state.data.id, player.id);
  assert.equal(state.data.money, 10000);

  const noToken = await call(env, "/api/state");
  assert.equal(noToken.status, 401);
  assert.match(noToken.data.error, /غير مصرح/);

  const badToken = await call(env, "/api/state", { token: "deadbeef" });
  assert.equal(badToken.status, 401);

  const noTokenUpgrade = await call(env, "/api/upgrade", { method: "POST", body: { building: "palace" } });
  assert.equal(noTokenUpgrade.status, 401);
});

test("upgrade: تكلفة 500×المستوى وهيبة +1", async () => {
  const env = makeEnv();
  const { token } = await register(env);

  const up = await call(env, "/api/upgrade", { method: "POST", token, body: { building: "palace" } });
  assert.equal(up.status, 200, up.text);
  assert.equal(up.data.player.money, 9500);
  assert.equal(up.data.player.prestige, 11);
  const palace = up.data.player.buildings.find((b) => b.id === "palace");
  assert.equal(palace.level, 2);
  assert.equal(palace.upgrade_cost, 1000);
  assert.match(up.data.message, /قصر زعيم المافيا بقى مستوى 2/);

  const unknown = await call(env, "/api/upgrade", { method: "POST", token, body: { building: "nope" } });
  assert.equal(unknown.status, 400);
});

test("train: التجنيد بأعداد للدراجين والمرتزقة بس", async () => {
  const env = makeEnv();
  const { token } = await register(env);

  const trained = await call(env, "/api/train", {
    method: "POST",
    token,
    body: { building: "bikers", count: 10 },
  });
  assert.equal(trained.status, 200, trained.text);
  assert.equal(trained.data.player.money, 9000);
  assert.equal(trained.data.player.troops["الدراجين"], 10);
  assert.match(trained.data.message, /بدأ التدريب في نادي الدراجين: 10 الدراجين/);

  // القصر مفيهوش تجنيد بأعداد: الحراس بيقدموا على وظيفة.
  const palace = await call(env, "/api/train", {
    method: "POST", token, body: { building: "palace", count: 10 },
  });
  assert.equal(palace.status, 400);
  assert.match(palace.data.error, /مفيهوش تجنيد بأعداد/);

  // منزل العائلة: جنود العائلة ملغيون نهائيًا.
  const family = await call(env, "/api/train", {
    method: "POST", token, body: { building: "training", units: { "رجالة الشارع": 5 } },
  });
  assert.equal(family.status, 400);
  assert.match(family.data.error, /مفيهوش تجنيد بأعداد/);

  // المرآب: مفيش تجنيد سائقين.
  const garage = await call(env, "/api/train", {
    method: "POST", token, body: { building: "garage", units: { "سائقين الهروب": 5 } },
  });
  assert.equal(garage.status, 400);
  assert.match(garage.data.error, /مفيهوش تجنيد بأعداد/);

  // نوع مش من أنواع المبنى مرفوض.
  const wrong = await call(env, "/api/train", {
    method: "POST", token,
    body: { building: "bikers", units: { "المرتزقة": 5 } },
  });
  assert.equal(wrong.status, 400);
  assert.match(wrong.data.error, /مش بيتدرب في نادي الدراجين/);

  // فلوس مش كفاية: 100 مرتزق ×150 = 15000 والمتاح 9000، بلا أي خصم.
  const broke = await call(env, "/api/train", {
    method: "POST", token,
    body: { building: "mercenaries", units: { "المرتزقة": 100 } },
  });
  assert.equal(broke.status, 400);
  assert.equal(broke.data.need, 15000);
  const after = await call(env, "/api/state", { token });
  assert.equal(after.data.money, 9000);
  assert.ok(!after.data.troops["المرتزقة"]);
  assert.ok(!("رجالة الشارع" in after.data.troops), "جنود العائلة غايبين");
});

test("scenario: تسلسل لحد الحكيم وقتل الحكيم في دوره", async () => {
  const env = makeEnv();
  const { token } = await register(env);

  // اختيار غير صالح مرفوض.
  const bad = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 99 } });
  assert.equal(bad.status, 400);

  // فيني (اختيار 0): هيبة 10 -> 15
  let r = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 0 } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.prestige, 15);
  assert.equal(r.data.player.scenario.id, 2);
  assert.equal(r.data.player.scenario.from, "فيفيان كروس");

  // فيفيان (اختيار 0): هيبة 15 -> 20، مستوى 2، والدور على الحكيم.
  r = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 0 } });
  assert.equal(r.data.player.prestige, 20);
  assert.equal(r.data.player.level, 2);
  assert.equal(r.data.player.scenario.id, 3);
  assert.equal(r.data.player.scenario.from, "الحكيم");
  assert.deepEqual(r.data.player.scenario.choices, ["أقبل النصيحة", "أرفض النصيحة", "أقتله"]);
  // النتيجة لسه مبهمة قبل القرار: مفيش ذكر للثأر/العواقب في الحالة المعروضة.
  assert.ok(!JSON.stringify(r.data.player.scenario).includes("ثأر"));

  // قتل الحكيم: هيبة 20 -> 17 (نزول بطيء نسبي قرب الحد الأدنى، -3 بالكتير)،
  // حرارة +15، دخل -1,500، ولاء 50 -> 45، ورسالة زعيم ورد محفوظان.
  r = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 2 } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.data.message, /قتلت الحكيم/);
  assert.equal(r.data.player.prestige, 17);
  assert.equal(r.data.player.heat, 15);
  assert.equal(r.data.player.money, 8500);
  assert.equal(r.data.player.loyalty, 45);
  assert.match(r.data.dialogue.boss, /اقتلوه/);
  assert.match(r.data.dialogue.reply, /الدم بيجيب دم/);
  assert.deepEqual(r.data.dialogue.effects, { prestige: -3, power: -3, heat: 15, money: -1500, loyalty: -5, prestige_earned: -3, prestige_before: 20, prestige_after: 17, prestige_capped: false, prestige_floored: false, gems: 0 });
  assert.equal(r.data.player.level, 2); // XP من السيناريوهات رفع المستوى
  // اللي بعده بالترتيب: خيانة من الداخل.
  assert.equal(r.data.player.scenario.id, 4);
});

test("collect: دخل متراكم بحد أقصى 120 دقيقة", async () => {
  const env = makeEnv();
  const { token } = await register(env);

  // جمع فوري: مفيش دخل يذكر.
  let r = await call(env, "/api/collect", { method: "POST", token, body: {} });
  assert.equal(r.status, 200);
  assert.equal(r.data.player.money, 10000);

  // نرجّع last_income 10 ساعات لورا في D1 الوهمي: الحد 120 دقيقة.
  // مجموع دخل المباني مستوى 1 = 3105/ساعة، فالكسب = 120×3105/60 = 6210.
  const row = env.DB.rows.get(token);
  const storedState = JSON.parse(row.state);
  storedState.last_income = Math.floor(Date.now() / 1000) - 10 * 3600;
  row.state = JSON.stringify(storedState);

  r = await call(env, "/api/collect", { method: "POST", token, body: {} });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 16210);
  assert.match(r.data.message, /الدخل انضاف تلقائيًا \+/);
});

test("leaderboard: تظهر بعد التسجيل وتتحدث مع تغيّر الهيبة", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم أول", "نابولي");
  await register(env, "زعيم تاني", "باليرمو");

  let board = await call(env, "/api/leaderboard");
  assert.equal(board.status, 200);
  assert.equal(board.data.length, 2);
  assert.ok(board.data.every((e) => typeof e.name === "string" && typeof e.prestige === "number"));
  assert.ok(!("id" in board.data[0]), "المعرف الداخلي مش بيظهر");

  // تطوير يرفع هيبة الأول لـ12 فيتصدر.
  await call(env, "/api/upgrade", { method: "POST", token: a.token, body: { building: "bank" } });
  board = await call(env, "/api/leaderboard");
  assert.equal(board.data[0].name, "زعيم أول");
  assert.equal(board.data[0].prestige, 11);
  assert.equal(board.data[1].prestige, 10);
});

test("الواجهة v2.3: portrait، خريطة واحدة متصلة، أسماء فوق المباني، كل الأزرار", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.equal(page.status, 200);
  const html = page.text;
  assert.match(html, /lang="ar" dir="rtl"/);
  assert.match(html, /\/img\/map-v333-lo\.webp/);
  assert.match(html, /\/img\/icon\.webp/);
  assert.match(html, /لف الموبايل بالطول/);
  assert.match(html, /hotspot/);
  assert.match(html, /mapWorld/);
  assert.match(html, /pointerdown/);
  assert.match(html, /zoomStep/);
  assert.match(html, /touch-action:none/);
  assert.match(html, /b-label/);
  assert.ok(!html.includes("tile-map"), "مفيش بلاطات في v2");
  assert.ok(!/src="https?:\/\//.test(html), "مفيش صور خارجية");
  assert.ok(!html.includes("base64"), "مفيش صور base64");
  for (const fn of ["openBuilding","openScenario","openFamily","openEvents","openShop","openBoard","openChat","toggleMusic","closePanels","startTraining","updateTrainTotal","logout"]) {
    assert.match(html, new RegExp(fn), fn);
  }
  for (const apiPath of ["/api/register","/api/upgrade","/api/train","/api/scenario","/api/collect","/api/leaderboard"]) {
    assert.ok(html.includes(apiPath), apiPath);
  }
  assert.match(html, /AudioContext/);
  assert.match(html, /walker/);
  assert.match(html, /localStorage/);
});

test("سيناريوهات بالترتيب 11 + رشوة", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم القصة", "نابولي");
  assert.equal(a.player.scenario.title, "الزقاق الأول");
  assert.equal(a.player.scenario.total, 11);
  assert.ok(!("effects" in a.player.scenario), "النتائج مبهمة قبل القرار");
  const titles = [];
  let p = a.player;
  for (let i = 0; i < 9; i++) {
    titles.push(p.scenario.title);
    const r = await call(env, "/api/scenario", { method: "POST", token: a.token, body: { choice: 0 } });
    assert.equal(r.status, 200);
    p = r.data.player;
  }
  assert.deepEqual(titles, ["الزقاق الأول","اجتماع الليلة","الحكيم وسط الحرب","خيانة من الداخل","تفاوض على الميزان","هجوم على القصر","إنقاذ من المستشفى","صفقة الكازينو","محاكمة القاضي"]);
  const bribe = await call(env, "/api/bribe", { method: "POST", token: a.token, body: {} });
  assert.equal(bribe.status, 200);
});

test("خدمة الصور من KV: webp للمباني وjpg للغلاف وكاش طويل", async () => {
  const env = makeEnv();
  const riff = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]); // "RIFF" + بايتات
  await env.DONDARO_KV.put("img:palace", riff);
  await env.DONDARO_KV.put("img:cover", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));

  const imgRes = await worker.fetch(new Request("http://localhost/img/palace.webp"), env);
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers.get("Content-Type"), "image/webp");
  assert.match(imgRes.headers.get("Cache-Control"), /max-age=31536000/);
  const bytes = new Uint8Array(await imgRes.arrayBuffer());
  assert.deepEqual([...bytes], [...riff]);

  const coverRes = await worker.fetch(new Request("http://localhost/img/cover.jpg"), env);
  assert.equal(coverRes.status, 200);
  assert.equal(coverRes.headers.get("Content-Type"), "image/jpeg");

  // صورة لسه ما اترفعتش -> 404 (الواجهة تعرض تدرج بديل).
  const missingImg = await call(env, "/img/bank.webp");
  assert.equal(missingImg.status, 404);

  // قائمة بيضاء: مفيش قراءة مفاتيح KV عشوائية من مسار الصور.
  const evil = await call(env, "/img/leaderboard.webp");
  assert.equal(evil.status, 404);
  const evil2 = await call(env, "/img/player.webp");
  assert.equal(evil2.status, 404);
});

test("v2.1 collect: رسالة واضحة حتى لو الدخل صفر، وباقي الدقيقة ما بيضيعش", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.income_per_hour, 3105);
  // جمع فوري: رسالة صريحة إن لسه مفيش دخل جاهز (مش "تمام" مبهمة).
  let r = await call(env, "/api/collect", { method: "POST", token, body: {} });
  assert.equal(r.status, 200);
  assert.match(r.data.message, /الدخل بيزيد تلقائيًا/);
  assert.equal(r.data.player.money, 10000);
  // 90 ثانية عدت: التسوية بالثانية بمعدل 3105/ساعة = 77، والكسر يفضل محفوظًا.
  const row = env.DB.rows.get(token);
  const st = JSON.parse(row.state);
  st.last_income = Math.floor(Date.now() / 1000) - 90;
  row.state = JSON.stringify(st);
  r = await call(env, "/api/collect", { method: "POST", token, body: {} });
  assert.equal(r.data.player.money, 10077);
  assert.match(r.data.message, /الدخل انضاف تلقائيًا/);
  const after = JSON.parse(env.DB.rows.get(token).state);
  assert.ok(Math.floor(Date.now() / 1000) - after.last_income < 2, "كسر العملة محفوظ داخل المؤقت");
});

test("v2.1 واجهة خفيفة: أشخاص قليلون بأسماء فعلية، بلا rAF، أصول بإصدار، لوحات أصغر", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  const html = page.text;
  assert.ok((html.match(/requestAnimationFrame/g)||[]).length<=5, "كاميرا + أشخاص 3D + حلقة مركبات واحدة (مرجعان: فحص وربط)");
  assert.ok(!html.includes("مبعوث"), "مفيش مسميات وهمية");
  for (const name of ["فيني", "برونو كوستا", "كلارا مينديز", "فيكتور الذئب", "الشيف"]) {
    assert.ok(html.includes(name), name);
  }
  assert.match(html, /\/img\/map-v333-lo\.webp\?v=46/); assert.match(html, /map-v333-t/);
  assert.match(html, /\/img\/icon\.webp\?v=28/);
  assert.match(html, /autoIncome/); assert.ok(!html.includes("اجمع الدخل") && html.includes("moneyPopup"), "لا زر جمع يدوي؛ الدخل تلقائي"); assert.ok(!html.includes("ادفع الرشوة"), "لا رشوة في المتجر");
  assert.match(html, /\.close-x\{width:40px;height:40px/);
  assert.match(html, /\.panel\{width:min\(520px,92vw\)/);
  assert.match(html, /animation:pace/);
  // ETag: إعادة التحقق ترجع 304 من غير جسم.
  const etag = page.res.headers.get("ETag");
  assert.ok(etag);
  const again = await worker.fetch(
    new Request("http://localhost/", { headers: { "If-None-Match": etag } }), env);
  assert.equal(again.status, 304);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v2.1 أحجام الأصول المضغوطة أصغر من v2", async () => {
  const { readFileSync, statSync } = await import("node:fs");
  const { createHash } = await import("node:crypto");
  const manifest = JSON.parse(readFileSync(
    new URL("../assets/asset-sizes-manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.referenceVersion, "v2");
  const { embeddedUnitImage, embeddedLegacyAsset } = await import("../src/unit-images.js");
  for (const [file, info] of Object.entries(manifest.assets)) {
    assert.equal(info.delivery, "embedded-base64-in-src/unit-images.js", file);
    const bytes = embeddedUnitImage(file) || embeddedLegacyAsset(file);
    assert.ok(bytes, file + " مضمّنة في الكود");
    assert.equal(bytes.length, info.currentBytes, file + " الحجم الموثق");
    assert.equal(createHash("sha256").update(bytes).digest("hex"), info.sha256, file + " البصمة");
    if (info.referenceBytes)
      assert.ok(bytes.length < info.referenceBytes,
        file + " " + bytes.length + " < " + info.referenceBytes);
  }
});

test("تدريب مجمع: الدراجون نوعان بطلب واحد، وباقي المباني بلا خانات تدريب", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  const trainable = player.buildings.filter((b) => b.trainable).map((b) => b.id);
  assert.deepEqual(trainable, ["bikers", "mercenaries"], "التجنيد بأعداد للدراجين والمرتزقة بس");
  for (const b of player.buildings) {
    if (!trainable.includes(b.id)) assert.deepEqual(b.units, [], b.id + " بلا وحدات تدريب");
  }
  const bikers = player.buildings.find((b) => b.id === "bikers");
  assert.deepEqual(bikers.units.map((u) => u.name).slice(0,2), ["الدراجين", "دراجون هجوميون"]); assert.equal(bikers.units.length, 8);
  // 3 دراجين ×100 + 2 دراجون هجوميون ×200 = 700
  const r = await call(env, "/api/train", {
    method: "POST", token,
    body: { building: "bikers", units: { "الدراجين": 3, "دراجون هجوميون": 2 } },
  });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 9300);
  assert.equal(r.data.player.troops["الدراجين"], 3);
  assert.equal(r.data.player.troops["دراجون هجوميون"], 2);
  const units = r.data.player.buildings.find((b) => b.id === "bikers").units;
  assert.deepEqual(units.map((u) => u.owned).slice(0,2), [3, 2]);
  // تدريب مرتزقة مجمع كمان
  const m = await call(env, "/api/train", {
    method: "POST", token,
    body: { building: "mercenaries", units: { "المرتزقة": 2, "قناصة مرتزقة": 1 } },
  });
  assert.equal(m.status, 200, m.text);
  assert.equal(m.data.player.money, 9300 - 600);
  assert.equal(m.data.player.troops["المرتزقة"], 2);
  // أعداد صفر/فاضية مرفوضة برسالة واضحة.
  const empty = await call(env, "/api/train", {
    method: "POST", token, body: { building: "bikers", units: { "الدراجين": 0 } },
  });
  assert.equal(empty.status, 400);
  // شخصيات فريدة بكروت بس: زيرو في البرج، صوفيا وكلارا في المستشفى، كايرو في المرآب.
  const tower = player.buildings.find((b) => b.id === "tower");
  assert.match(tower.staff.join(" "), /زيرو/);
  const hospital = player.buildings.find((b) => b.id === "hospital");
  assert.match(hospital.staff.join(" "), /صوفيا/);
  assert.match(hospital.staff.join(" "), /كلارا مينديز/);
  const garage = player.buildings.find((b) => b.id === "garage");
  assert.match(garage.staff.join(" "), /كايرو/);
});

test("مقتنيات الزعيم: شراء محفوظ وهيبة مرة واحدة ورفض التكرار ونقص الفلوس", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.items.length, 8);
  assert.ok(player.items.every((i) => !i.owned));
  // ساعة الدهب 8000 من 10000، هيبة 10 -> 11 (مقتنى +1)
  let r = await call(env, "/api/buy-item", { method: "POST", token, body: { item: "watch" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 2000);
  assert.equal(r.data.player.prestige, 11);
  assert.equal(r.data.player.items.find((i) => i.id === "watch").owned, true);
  // شراء مكرر مرفوض بلا خصم
  r = await call(env, "/api/buy-item", { method: "POST", token, body: { item: "watch" } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /عندك بالفعل/);
  // نقص فلوس: الطيارة 150000 ومعاه 2000
  r = await call(env, "/api/buy-item", { method: "POST", token, body: { item: "plane" } });
  assert.equal(r.status, 400);
  assert.equal(r.data.need, 150000);
  const st = await call(env, "/api/state", { token });
  assert.equal(st.data.money, 2000);
  assert.equal(st.data.prestige, 11);
  assert.equal(st.data.items.find((i) => i.id === "watch").owned, true);
});

test("v2.2: منزل العائلة وكارت الشخصية ومنح مكافأة وموسيقى الرعب", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.buildings.find((b) => b.id === "training").name, "منزل العائلة");
  const page = await call(env, "/");
  for (const s of ["منزل العائلة", "BUILDING_CHARS", "فيفيان كروس", "كلارا مينديز", "برونو كوستا", "منح مكافأة", "openCharCard", "grantReward",
                   "silent-square.mp3?v=337", "object-fit:fill"]) {
    assert.ok(page.text.includes(s), s);
  }
  assert.ok(page.text.includes("training_center"), "مركز التدريب مبنى جديد مستقل عن منزل العائلة");
  let r = await call(env, "/api/reward", { method: "POST", token, body: { character: "roco" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 9500);
  assert.equal(r.data.player.prestige, 11);
  assert.equal(r.data.player.rewards.roco, 1);
  r = await call(env, "/api/reward", { method: "POST", token, body: { character: "ghost" } });
  assert.equal(r.status, 400);
  // نقص الفلوس: اشتري ساعة (8000) ثم مكافآت لحد ما تخلص
  r = await call(env, "/api/buy-item", { method: "POST", token, body: { item: "watch" } });
  assert.equal(r.status, 200, r.text);
  for (let i = 0; i < 3; i++) {
    r = await call(env, "/api/reward", { method: "POST", token, body: { character: "roco" } });
    assert.equal(r.status, 200, r.text);
  }
  r = await call(env, "/api/reward", { method: "POST", token, body: { character: "roco" } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /ما اتخصمش/);
  // الموسيقى من KV
  await env.DONDARO_KV.put("audio:silent-square", new Uint8Array([1, 2, 3]));
  const audio = await worker.fetch(new Request("http://localhost/audio/silent-square.mp3?v=337"), env);
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get("Content-Type"), "audio/mpeg");
  assert.deepEqual([...new Uint8Array(await audio.arrayBuffer())], [1, 2, 3]);
  // الموسيقى المعتمدة تبدأ مع اللعبة، ولو المتصفح منع autoplay تبدأ مع أول تفاعل،
  // وزر الموسيقى يقدر يكتمها فلا تعود تلقائيًا.
  for (const marker of ["musicWanted=true", "startMusic(true)", "armMusicStart",
                        "pointerdown", "touchstart", "keydown", "musicWanted=false"]) {
    assert.ok(page.text.includes(marker), marker);
  }
});

test("خريطة الميناء: الميناء داخل السور وحراسه بالتقديم على وظيفة", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  const port = player.buildings.find((b) => b.id === "port");
  assert.equal(port.name, "الميناء");
  assert.deepEqual(port.units, [], "الميناء بلا تدريب بأعداد");
  assert.equal(port.applicants.length, 1);
  assert.equal(port.applicants[0].role, "port_guard");
  assert.ok(port.applicants[0].pending, "متقدم حارس ميناء مستني القرار");
  const r = await call(env, "/api/train", { method: "POST", token,
    body: { building: "port", units: { "عمال الميناء": 2 } } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /مفيهوش تجنيد بأعداد/);
  const page = await call(env, "/");
  assert.ok(page.text.includes("port:{x:7,y:85.5"), "منطقة ضغط الميناء على موضعه الجديد");
  assert.ok(page.text.includes("palace:{x:33.5,y:25"), "مناطق الضغط على الخريطة الجديدة لا القديمة");
});

test("لغة كل لاعب: اختيار عند التسجيل وتغيير من الإعدادات محفوظ", async () => {
  const env = makeEnv();
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "Boss EN", city: "نابولي", lang: "en" } });
  assert.equal(reg.status, 200);
  assert.equal(reg.data.player.lang, "en");
  const ar = await register(env, "زعيم عربي", "نابولي");
  assert.equal(ar.player.lang, "ar");
  const sw = await call(env, "/api/language", { method: "POST", token: ar.token, body: { lang: "en" } });
  assert.equal(sw.status, 200);
  assert.equal(sw.data.player.lang, "en");
  const st = await call(env, "/api/state", { token: ar.token });
  assert.equal(st.data.lang, "en");
  const page = await call(env, "/");
  assert.match(page.text, /regLang/);
  assert.match(page.text, /setLang\('en'\)/);
  assert.match(page.text, /منح مكافأة/);
  assert.match(page.text, /Grant Reward/);
});

test("المقتنيات فاضية والشراء من المتجر ثم تطوير بالهيبة بس", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم المقتنيات", "نابولي");
  assert.ok(a.player.items.every((it) => !it.owned && it.level === 0));
  const up0 = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "watch" } });
  assert.equal(up0.status, 400);
  const buy = await call(env, "/api/buy-item", { method: "POST", token: a.token, body: { item: "watch" } });
  assert.equal(buy.status, 200);
  const watch = buy.data.player.items.find((it) => it.id === "watch");
  assert.equal(watch.level, 1);
  assert.equal(watch.upgrade_cost, 2000);
  const before = buy.data.player.prestige;
  const up = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "watch" } });
  assert.equal(up.status, 200);
  const w2 = up.data.player.items.find((it) => it.id === "watch");
  assert.equal(w2.level, 2);
  assert.equal(w2.upgrade_cost, 4000);
  assert.equal(up.data.player.prestige, before + 1);
  assert.equal(up.data.player.money, 0);
  const poor = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "watch" } });
  assert.equal(poor.status, 400);
  const page = await call(env, "/");
  assert.match(page.text, /مقتنياتك فاضية/);
  assert.match(page.text, /upgradeItem/);
});

test("كارت الشخصية: ترقية ومهمة خاصة وحوار بلا زر رجوع", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم الكروت", "نابولي");
  const pro = await call(env, "/api/promote", { method: "POST", token: a.token, body: { character: "roco" } });
  assert.equal(pro.status, 200);
  assert.equal(pro.data.player.char_levels.roco, 2);
  assert.equal(pro.data.player.money, 9000);
  const mis = await call(env, "/api/char-mission", { method: "POST", token: a.token, body: { character: "roco" } });
  assert.equal(mis.status, 200);
  assert.equal(mis.data.player.money, 9000 + 1000);
  const mis2 = await call(env, "/api/char-mission", { method: "POST", token: a.token, body: { character: "roco" } });
  assert.equal(mis2.status, 400);
  const dia = await call(env, "/api/char-dialogue", { method: "POST", token: a.token, body: { character: "roco", choice: 1 } });
  assert.equal(dia.status, 200);
  assert.equal(dia.data.player.money, 10000 + 1200);
  const page = await call(env, "/");
  assert.match(page.text, /promoteChar/);
  assert.match(page.text, /charMission/);
  assert.match(page.text, /charDialogue/);
  assert.ok(!page.text.includes("ارجع لمنزل العائلة"), "زر الرجوع ملغي");
});

test("سكربت الواجهة المقدَّم سليم نحويًا (عطل الخريطة السوداء)", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  const m = page.text.match(/<script>([\s\S]*)<\/script>\s*<\/body>/);
  assert.ok(m, "يوجد سكربت واجهة");
  // أي خطأ نحوي هنا يقتل الواجهة كلها: خريطة سوداء وعدادات «-» وأزرار ميتة
  assert.doesNotThrow(() => new Function(m[1]));
});

test("قسم الشرطة داخل السور ودييجو وحرارة الشرطة والأجواء", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم الشرطة", "نابولي");
  const police = a.player.buildings.find((b) => b.id === "police");
  assert.ok(police, "مبنى قسم الشرطة موجود");
  assert.equal(police.level, 1);
  const page = await call(env, "/");
  assert.match(page.text, /قسم الشرطة/);
  assert.match(page.text, /الضابط دييجو/);
  assert.match(page.text, /id="heat">/);
  assert.match(page.text, /data-ambience/);
  assert.match(page.text, /ambienceForHour/);
  assert.ok(!page.text.includes("b-glow"), "لا دواير توهج على الخريطة");
});

test("المحكمة داخل السور والقاضي فولكوف", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم المحكمة", "نابولي");
  assert.ok(a.player.buildings.find((b) => b.id === "court"));
  assert.equal(a.player.buildings.length, 24);
  const page = await call(env, "/");
  assert.match(page.text, /المحكمة/);
  assert.match(page.text, /القاضي فولكوف/);
});

test("تقديم على وظيفة: قبول ورفض وولاء وهيبة ومتقدم جديد بعد فترة", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.loyalty, 50);
  assert.deepEqual(player.applicants.map((a) => a.role),
    ["guard", "sniper", "port_guard", "comms", "hacker"]);
  for (const a of player.applicants) {
    assert.ok(a.pending, a.role + " عنده متقدم");
    assert.ok(a.pending.name && a.pending.nationality && a.pending.traits, "كارت المتقدم كامل");
    assert.ok(a.pending.cost > 0 && a.pending.skill > 0 && a.pending.loyalty > 0);
    assert.equal(a.hired, 0);
  }
  const guard = player.applicants[0];
  assert.equal(guard.building, "palace");
  // قبول الحارس: مرتب 300، هيبة +1، ولاء +3 (ولاؤه 88)، ويتضاف للقوات.
  let r = await call(env, "/api/applicant", { method: "POST", token,
    body: { role: "guard", applicant_id: guard.pending.id, decision: "accept" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 9700);
  assert.equal(r.data.player.prestige, 11);
  assert.equal(r.data.player.loyalty, 53);
  assert.equal(r.data.player.troops["الحراس"], 1);
  const guardAfter = r.data.player.applicants.find((a) => a.role === "guard");
  assert.equal(guardAfter.pending, null, "مفيش متقدم تاني فورًا");
  assert.ok(guardAfter.next_in_seconds > 0, "المتقدم الجديد بعد فترة");
  assert.equal(guardAfter.hired, 1);
  // إعادة حسم نفس الطلب مرفوضة.
  r = await call(env, "/api/applicant", { method: "POST", token,
    body: { role: "guard", applicant_id: guard.pending.id, decision: "accept" } });
  assert.equal(r.status, 400);
  // رفض القناصة: هيبة -1 وولاء -2 ومتقدم جديد بعد فترة.
  const sniper = player.applicants[1];
  r = await call(env, "/api/applicant", { method: "POST", token,
    body: { role: "sniper", applicant_id: sniper.pending.id, decision: "reject" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.prestige, 10);
  assert.equal(r.data.player.loyalty, 51);
  assert.ok(!r.data.player.troops["القناصة"]);
  assert.equal(r.data.player.applicants.find((a) => a.role === "sniper").pending, null);
  // قرار غلط ووظيفة غلط مرفوضان.
  r = await call(env, "/api/applicant", { method: "POST", token, body: { role: "hacker", decision: "maybe" } });
  assert.equal(r.status, 400);
  r = await call(env, "/api/applicant", { method: "POST", token, body: { role: "driver", decision: "accept" } });
  assert.equal(r.status, 400);
  // نقص الفلوس: اصرف على مقتنى ثم قبول الهاكر (800) يترفض بلا خصم والمتقدم يفضل.
  r = await call(env, "/api/buy-item", { method: "POST", token, body: { item: "watch" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 1700);
  r = await call(env, "/api/train", { method: "POST", token, body: { building: "mercenaries", units: { "المرتزقة": 6 } } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 800);
  r = await call(env, "/api/train", { method: "POST", token, body: { building: "bikers", units: { "الدراجين": 1 } } });
  assert.equal(r.data.player.money, 700);
  const hacker = r.data.player.applicants.find((a) => a.role === "hacker");
  r = await call(env, "/api/applicant", { method: "POST", token,
    body: { role: "hacker", applicant_id: hacker.pending.id, decision: "accept" } });
  assert.equal(r.status, 400);
  assert.equal(r.data.need, 800);
  const st = await call(env, "/api/state", { token });
  assert.equal(st.data.money, 700, "ما اتخصمش أي حاجة");
  assert.ok(st.data.applicants.find((a) => a.role === "hacker").pending, "الهاكر لسه مستني القرار");
  // تنظيف قوات النظام القديم: جنود العائلة والسائقون يتمسحون،
  // والحراس الشخصيون يتحولون لحراس حفاظًا على التقدم.
  const row = env.DB.rows.get(token);
  const stored = JSON.parse(row.state);
  stored.troops["رجالة الشارع"] = 5;
  stored.troops["مقاتلون"] = 3;
  stored.troops["سائقين الهروب"] = 4;
  stored.troops["الحراس الشخصيون"] = 2;
  row.state = JSON.stringify(stored);
  const cleaned = await call(env, "/api/state", { token });
  assert.ok(!("رجالة الشارع" in cleaned.data.troops), "جنود العائلة اتمسحوا");
  assert.ok(!("مقاتلون" in cleaned.data.troops));
  assert.ok(!("سائقين الهروب" in cleaned.data.troops), "السائقون اتمسحوا");
  assert.equal(cleaned.data.troops["الحراس"], 3, "حارس مقبول + 2 حراس شخصيون اتحولوا");
  // الواجهة: طلبات توظيف وقبول/رفض، وبلا جنود عائلة أو شراء حراس.
  const page = await call(env, "/");
  for (const s of ["طلبات التوظيف", "decideApplicant", "/api/applicant", "✅ قبول", "❌ رفض", "ولاء العيلة"]) {
    assert.ok(page.text.includes(s), s);
  }
  for (const s of ["جنود العائلة", "رجالة الشارع", "اشتري الحراس", "ديزل"]) {
    assert.ok(!page.text.includes(s), "غايب: " + s);
  }
});

test("عدّاد الدخل وأرقام إنجليزية في كل الواجهات", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.income_pending, 0);
  assert.equal(player.income_per_hour, 3105);
  assert.equal(player.income_cap, 6210);
  // ساعة عدت: إعادة فتح الحالة تسوّي 3105 تلقائيًا وتضيفها للفلوس.
  const row = env.DB.rows.get(token);
  const st = JSON.parse(row.state);
  st.last_income = Math.floor(Date.now() / 1000) - 3600;
  row.state = JSON.stringify(st);
  const s2 = await call(env, "/api/state", { token });
  assert.equal(s2.data.money, 13105);
  assert.equal(s2.data.income_pending, 0);
  const s3 = await call(env, "/api/state", { token });
  assert.equal(s3.data.money, 13105, "إعادة التحميل لا تكرر الدخل");
  // رسائل السيرفر بأرقام إنجليزية
  const r = await call(env, "/api/train", { method: "POST", token,
    body: { building: "mercenaries", units: { "المرتزقة": 100 } } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /15,000/);
  assert.ok(!/[٠-٩]/.test(r.data.error), "مفيش أرقام عربية في الرسالة");
  const page = await call(env, "/");
  assert.ok(!page.text.includes("ar-EG"), "مفيش تنسيق أرقام عربي");
  assert.match(page.text, /id="incomePill"/);
  assert.match(page.text, /body\.panel-open #incomePill\{display:none\}/);
  assert.match(page.text, /renderIncome/);
  assert.match(page.text, /toLocaleString\('en-US'\)/);
});

test("v2.8: زعيم بلا مكافأة لنفسه وخريطة بلاطات وزوم عميق وبلا بره السور", async () => {
  const env = makeEnv();
  const { token } = await register(env);
  const r = await call(env, "/api/reward", { method: "POST", token, body: { character: "don" } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /ما يمنحش نفسه/);
  const page = await call(env, "/");
  assert.ok(!page.text.includes("بره السور"));
  assert.ok(!page.text.includes("شخصيات المبنى</b>"));
  assert.match(page.text, /Math\.min\(4\.5/);
  assert.match(page.text, /ensureTiles/);
  await env.DONDARO_KV.put("img:map-t0", new Uint8Array([1,2,3]));
  const tile = await worker.fetch(new Request("http://localhost/img/map-t0.webp"), env);
  assert.equal(tile.status, 200);
});

test("نظام الهيبة: سقف 100 ومساهمة الشخصيات والمحامي", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.prestige_max, 100);
  let r = await call(env, "/api/char-mission", { method: "POST", token, body: { character: "lawyer" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.prestige, 13);
  assert.equal(r.data.player.char_prestige.lawyer, 3);
  const row = env.DB.rows.get(token); row.prestige = 99;
  r = await call(env, "/api/char-mission", { method: "POST", token, body: { character: "victor" } });
  assert.equal(r.data.player.prestige, 100);
  const page = await call(env, "/");
  assert.match(page.text, /\/ 100/);
  assert.match(page.text, /المحامي أليخاندرو/);
  assert.match(page.text, /مساهمة/);
});

test("v2.9 هيبة: حد أدنى 10 ونزول بطيء وتحديات حسب المستوى", async () => {
  const env = makeEnv();
  const { token, player } = await register(env);
  assert.equal(player.prestige_min, 10);
  assert.equal(player.challenge.tier, "low");
  assert.equal(player.challenge.available, true);
  assert.ok(player.challenge.choices.length >= 3);
  // ترك التحدي عند الحد الأدنى: لا تنزل الهيبة عن 10 أبدًا.
  let r = await call(env, "/api/challenge", { method: "POST", token, body: { challenge_id: player.challenge.id, choice: 2 } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.prestige, 10);
  assert.equal(r.data.player.challenge.available, false);
  // إعادة نفس التحدي في التهدئة مرفوضة.
  r = await call(env, "/api/challenge", { method: "POST", token, body: { choice: 0 } });
  assert.equal(r.status, 400);
  // هيبة عالية = تحديات منافسين وسوق أكبر، والقرار الصح +5.
  const row = env.DB.rows.get(token);
  const st = JSON.parse(row.state); st.challenge_next_at = 0; st.challenge_seq = 0; row.state = JSON.stringify(st);
  row.prestige = 70;
  let state = await call(env, "/api/state", { token });
  assert.equal(state.data.challenge.tier, "high");
  r = await call(env, "/api/challenge", { method: "POST", token, body: { challenge_id: state.data.challenge.id, choice: 0 } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.prestige, 75);
  // هيبة متوسطة = تحديات سوق وإتاوات، والخطأ ينزل ببطء.
  const row2 = env.DB.rows.get(token);
  const st2 = JSON.parse(row2.state); st2.challenge_next_at = 0; st2.challenge_seq = 1; row2.state = JSON.stringify(st2);
  row2.prestige = 40;
  state = await call(env, "/api/state", { token });
  assert.equal(state.data.challenge.tier, "mid");
  r = await call(env, "/api/challenge", { method: "POST", token, body: { challenge_id: state.data.challenge.id, choice: 2 } });
  assert.equal(r.data.player.prestige, 38);
  const page = await call(env, "/");
  assert.match(page.text, /challengeBubble/);
  assert.match(page.text, /openChallenge/);
  assert.match(page.text, /الحد الأدنى 10/);
});


test("الحكيم: قبول النصيحة ورفضها بنتائج هيبة وحرارة ودخل وولاء", async () => {
  for (const [choice, prestige, heat, money, loyalty] of [
    [0, 23, 0, 11000, 54],   // قبول: هيبة 20+3، حرارة 0، دخل +1,000، ولاء +4
    [1, 18, 6, 9500, 48],    // رفض: هيبة 20-2، حرارة +6، دخل -500، ولاء -2
  ]) {
    const env = makeEnv();
    const { token } = await register(env);
    await call(env, "/api/scenario", { method: "POST", token, body: { choice: 0 } });
    await call(env, "/api/scenario", { method: "POST", token, body: { choice: 0 } });
    const r = await call(env, "/api/scenario", { method: "POST", token, body: { choice } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.player.prestige, prestige);
    assert.equal(r.data.player.heat, heat);
    assert.equal(r.data.player.money, money);
    assert.equal(r.data.player.loyalty, loyalty);
    assert.ok(r.data.dialogue.boss && r.data.dialogue.reply, "رسالة زعيم ورد");
    assert.equal(r.data.player.scenario.id, 4);
  }
});

test("مكتبة الحوارات: 153 حوارًا وشاشة موحدة وروابط هندسية وخيانة", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم الحوارات", "نابولي");
  const counts = a.player.dialogue_counts;
  assert.equal(Object.keys(counts).length, 23);
  assert.equal(Object.values(counts).reduce((x, y) => x + y, 0), 153, "120 قديم + 21 دفعة ChatGPT + 12 لجابرييل وتاجر السلاح دون حذف");
  assert.equal(counts.gabriel, 6); assert.equal(counts.armsdealer, 6);
  assert.equal(counts.don, 1); assert.equal(counts.renata, 6); assert.equal(counts.giuseppe, 8, "جوزيبي + أهل السوق");
  assert.equal(counts.silvano, 7, "سيلفانو + الزعماء المنافسون");
  for (const id of ["wise","vivian","roco","victor","sofia","clara","cairo","anastasia","zero","valeria","chef","marco","fini","bruno","diego","volkov","lawyer"]) {
    assert.equal(counts[id], 7, id);
    assert.ok(a.player.dialogues[id].text && a.player.dialogues[id].choices.length === 3, id);
  }
  // محامي يكسب قضية -> درع قانوني يهدي حرارة حوار الضابط.
  const law = await call(env, "/api/char-dialogue", { method: "POST", token: a.token, body: { character: "lawyer", choice: 0, dialogue_id: a.player.dialogues.lawyer.id } });
  assert.equal(law.status, 200, law.text);
  assert.ok(law.data.dialogue.boss && law.data.dialogue.reply);
  assert.equal(law.data.player.flags.legal_shield, true);
  assert.equal(law.data.player.dialogues.lawyer.step, 2, "الحوار يدور للتالي");
  const heatBefore = law.data.player.heat;
  const diego = await call(env, "/api/char-dialogue", { method: "POST", token: a.token, body: { character: "diego", choice: 0 } });
  assert.equal(diego.status, 200, diego.text);
  assert.ok(diego.data.dialogue.effects.heat <= -3, "الدرع القانوني يهدي الحرارة");
  // ولاء منخفض -> حوار خيانة لفيكتور.
  const row = env.DB.rows.get(a.token);
  const st = JSON.parse(row.state); st.loyalty = 20; row.state = JSON.stringify(st);
  const state = await call(env, "/api/state", { token: a.token });
  assert.equal(state.data.dialogues.victor.betrayal, true);
  const bet = await call(env, "/api/char-dialogue", { method: "POST", token: a.token, body: { character: "victor", choice: 0, dialogue_id: "victor-betrayal" } });
  assert.equal(bet.status, 200, bet.text);
  assert.equal(bet.data.player.loyalty, 28);
  assert.ok(bet.data.player.prestige >= 10 && bet.data.player.prestige <= 100);
  const page = await call(env, "/");
  assert.match(page.text, /dlg-prestige/);
  assert.match(page.text, /اختر ردّك/);
  assert.match(page.text, /نتيجة القرار/);
  assert.match(page.text, /typing-dots/);
  assert.match(page.text, /crown-result/);
  assert.match(page.text, /wide-choice/);
  assert.ok(!page.text.includes("صلب ومهيب") && !page.text.includes("شيك ولذيذ"), "أوصاف التصميم لا تُكتب في اللعبة، الاسم فقط");
});


test("v3.2 كل المباني: مهارات شخصياتها وقوة وهيبة ورسالة نقص فلوس", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم المهارات", "نابولي");
  assert.equal(a.player.power, 10);
  assert.equal(a.player.power_max, 100);
  // كل مبنى له شخصيات مهارات ما عدا منزل العائلة الجامع، وكل شخصية
  // لها مبنى وشجرة من مهارتين.
  for (const b of a.player.buildings) {
    if (b.id !== "training" && !b.future) assert.ok(b.characters.length >= 1, b.id + " له شخصيات مهارات");
    assert.equal(b.skill_max_rank, b.open ? 1 : 0, b.id);
  }
  assert.equal(Object.keys(a.player.char_skills).length, 23);
  for (const [id, sk] of Object.entries(a.player.char_skills)) {
    assert.equal(sk.options.length, 2, id + " مهارتين للاختيار");
    assert.ok(sk.building && sk.building_name, id + " مبنى");
    assert.equal(sk.next_cost, 800, id);
    assert.equal(sk.unlocked, true, id);
  }
  // اختيار مهارة دييجو (قسم الشرطة) يرفع هيبة وقوة ويثبت الأسلوب.
  const skill = await call(env, "/api/upgrade-skill", { method: "POST", token: a.token, body: { character: "diego", branch: 0 } });
  assert.equal(skill.status, 200, skill.text);
  assert.equal(skill.data.player.money, 9200);
  assert.equal(skill.data.player.prestige, 11);
  assert.equal(skill.data.player.power, 12);
  assert.equal(skill.data.player.char_skills.diego.rank, 1);
  assert.match(skill.data.player.dialogues.diego.text, /تهدئة الحرارة/);
  const switchBranch = await call(env, "/api/upgrade-skill", { method: "POST", token: a.token, body: { character: "diego", branch: 1 } });
  assert.equal(switchBranch.status, 400);
  // الرتبة 2 مقفولة لحد ما قسم الشرطة يوصل مستوى 3.
  const locked = await call(env, "/api/upgrade-skill", { method: "POST", token: a.token, body: { character: "diego", branch: 0 } });
  assert.equal(locked.status, 400);
  assert.equal(locked.data.code, "skill_locked");
  assert.equal(locked.data.required_building_level, 3);
  await call(env, "/api/upgrade", { method: "POST", token: a.token, body: { building: "police" } });
  const up2 = await call(env, "/api/upgrade", { method: "POST", token: a.token, body: { building: "police" } });
  assert.equal(up2.data.player.buildings.find((b) => b.id === "police").level, 3);
  assert.match(up2.data.message, /اتفتحت رتبة مهارة 2/);
  const skill2 = await call(env, "/api/upgrade-skill", { method: "POST", token: a.token, body: { character: "diego", branch: 0 } });
  assert.equal(skill2.status, 200, skill2.text);
  assert.equal(skill2.data.player.char_skills.diego.rank, 2);
  // ترقية شخصية في مبنى تاني (كلارا/المستشفى) ترفع هيبة وقوة.
  const before = skill2.data.player;
  const pro = await call(env, "/api/promote", { method: "POST", token: a.token, body: { character: "clara" } });
  assert.equal(pro.data.player.prestige, before.prestige + 1);
  assert.equal(pro.data.player.power, before.power + 2);
  // القرار الخطأ ينزل هيبة وقوة، والصح يرفعهما (نزول بطيء وحد أدنى 10).
  const bad = await call(env, "/api/char-dialogue", { method: "POST", token: a.token, body: { character: "roco", choice: 2 } });
  assert.ok(bad.data.dialogue.effects.prestige < 0 && bad.data.dialogue.effects.power < 0);
  assert.ok(bad.data.player.power < pro.data.player.power);
  assert.ok(bad.data.player.prestige >= 10 && bad.data.player.prestige <= 100);
  const good = await call(env, "/api/char-dialogue", { method: "POST", token: a.token, body: { character: "victor", choice: 0 } });
  assert.ok(good.data.dialogue.effects.prestige > 0 && good.data.dialogue.effects.power > 0);
  assert.ok(good.data.player.power > bad.data.player.power);
  // نقص الفلوس: كود وneed/have وبلا خصم، لتطوير مبنى وشخصية ومهارة.
  const row = env.DB.rows.get(a.token); row.money = 100;
  for (const [path, body] of [
    ["/api/upgrade", { building: "casino" }],
    ["/api/promote", { character: "marco" }],
    ["/api/upgrade-skill", { character: "marco", branch: 0 }],
  ]) {
    const poor = await call(env, path, { method: "POST", token: a.token, body });
    assert.equal(poor.status, 400, path);
    assert.equal(poor.data.code, "insufficient_money", path);
    assert.ok(poor.data.need > 100 && poor.data.have === 100, path);
  }
  const state = await call(env, "/api/state", { token: a.token });
  assert.equal(state.data.money, 100, "ما اتخصمش أي حاجة");
  // واجهة: رسالة داخل الشاشة 3 ثوانٍ وزرين وشجرة مهارات وقوة.
  const page = await call(env, "/");
  for (const needle of ["moneyPopup", "showMoneyPopup", "setTimeout(hideMoneyPopup,3000)",
    "hideMoneyPopup", "روح للمتجر", "الفلوس مش كفاية يا زعيم", "skillTreeHtml",
    "upgradeSkill", "/api/upgrade-skill", "شجرة مهارات", "id=\"power\"",
    "upgradeBuilding", "moneyCheck"]) {
    assert.ok(page.text.includes(needle), needle);
  }
});


test("شاشة العصابة الدائرية: صفحات وأسهم وX وانضمام تلقائي وهوية حمراء ذهبية", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم العصابة", "نابولي");
  assert.equal(a.player.gang_members.length, 23, "كل الشخصيات في قائمة العصابة");
  assert.ok(a.player.gang_members.some((m) => m.id === "gabriel" && m.name === "جابرييل"));
  assert.ok(a.player.gang_members.some((m) => m.id === "armsdealer" && m.name === "تاجر السلاح"));
  const before = a.player.gang_members.length;
  const guard = a.player.applicants.find((x) => x.role === "guard");
  assert.ok(guard.pending);
  const accept = await call(env, "/api/applicant", { method: "POST", token: a.token,
    body: { role: "guard", applicant_id: guard.pending.id, decision: "accept" } });
  assert.equal(accept.status, 200, accept.text);
  assert.match(accept.data.message, /انضم تلقائيًا لقائمة العصابة/);
  assert.equal(accept.data.player.gang_members.length, before + 1, "العضو الجديد انضم تلقائيًا");
  assert.ok(accept.data.player.gang_members.some((m) => m.id === guard.pending.id && m.name === guard.pending.name));
  const page = await call(env, "/");
  for (const needle of ["gang-btn", "border-radius:50%", "gang-grid", "gang-portrait",
    "gang-pager", "gang-arrow", "gang-page-num", "openFamily(gangPage",
    "العضو الجديد ينضم هنا تلقائيًا", "--don-red", "--don-gold",
    ".panel{border-color:var(--don-gold)", ".side-btn i", ".close-x"]) {
    assert.ok(page.text.includes(needle), needle);
  }
});


test("v3.3 دفعة ChatGPT: 21 حوارًا وتحويل دخل وحدود ومنع تكرار وفيرونا نوار", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم فيرونا", "نابولي");
  assert.equal(a.player.world.city, "فيرونا نوار");
  assert.deepEqual(a.player.world.chapters.map((c) => c.name),
    ["العودة", "السيطرة", "الصراع", "التوسع", "التحالفات", "حرب النفوذ", "العرش"]);
  assert.deepEqual(a.player.world.level_dialogues,
    { per_level: 2, total_levels: 60, total_choices: 360, json_received: true, imported_dialogues: 120, imported_choices: 360, conditional_branches: 7, conditional_choices: 21 });
  // دون أدريان: أول حوار له هو دفعة ChatGPT، الاسم فقط وخلفية مكتب.
  const don = a.player.dialogues.don;
  assert.equal(don.id, "cg-don-1"); assert.equal(don.from, "دون أدريان");
  assert.equal(don.scene, "office"); assert.equal(don.choices.length, 3);
  const r = await call(env, "/api/char-dialogue", { method: "POST", token: a.token,
    body: { character: "don", choice: 0, dialogue_id: "cg-don-1" } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.data.dialogue.effects,
    { prestige: 2, power: 2, heat: 0, money: 0, loyalty: 3, prestige_earned: 2, prestige_before: 10, prestige_after: 12, prestige_capped: false, prestige_floored: false, gems: 2 });
  assert.match(r.data.dialogue.boss, /لن أضيع وقتي/);
  assert.match(r.data.dialogue.reply, /هذا ما كنت أنتظره/);
  // تكرار نفس الحسم مرفوض ولا مكافأة مزدوجة.
  const row = env.DB.rows.get(a.token);
  const st = JSON.parse(row.state); st.char_dialogues = {}; row.state = JSON.stringify(st);
  const again = await call(env, "/api/char-dialogue", { method: "POST", token: a.token,
    body: { character: "don", choice: 0, dialogue_id: "cg-don-1" } });
  assert.equal(again.status, 400, "نفس الحوار لا يتكرر بنفس المكافأة");
  // تحويل الدخل: فيكتور اختيار +3 نقاط = +1,200 وحدة، بعد دورة حواراته الستة.
  const st2 = JSON.parse(row.state);
  st2.char_dialogue_seq = { victor: 6, giuseppe: 7, silvano: 6 };
  st2.char_dialogues = {}; row.state = JSON.stringify(st2);
  const state = await call(env, "/api/state", { token: a.token });
  assert.equal(state.data.dialogues.victor.id, "cg-victor-1");
  assert.equal(state.data.dialogues.victor.from, "فيكتور");
  assert.equal(state.data.dialogues.victor.scene, "mercenary");
  assert.equal(state.data.dialogues.giuseppe.id, "cg-market-1");
  assert.equal(state.data.dialogues.giuseppe.from, "أهل السوق");
  assert.equal(state.data.dialogues.silvano.id, "cg-rivals-1");
  assert.equal(state.data.dialogues.silvano.from, "الزعماء المنافسون");
  const vic = await call(env, "/api/char-dialogue", { method: "POST", token: a.token,
    body: { character: "victor", choice: 1, dialogue_id: "cg-victor-1" } });
  assert.equal(vic.status, 200, vic.text);
  assert.equal(vic.data.dialogue.effects.money, 1200, "+3 نقاط دخل = +1,200");
  assert.equal(vic.data.dialogue.effects.power, 1, "قوة صريحة من الجدول");
  assert.ok(vic.data.player.prestige >= 10 && vic.data.player.prestige <= 100);
  assert.ok(vic.data.player.loyalty >= 0 && vic.data.player.loyalty <= 100);
  assert.ok(vic.data.player.heat >= 0);
  const page = await call(env, "/");
  assert.match(page.text, /فيرونا نوار/);
});


test("v3.4 JSON مستويات 1-60: استيراد 60 حوارًا و180 اختيارًا مرة واحدة", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم المستويات", "نابولي");
  assert.equal(Object.values(a.player.dialogue_counts).reduce((x, y) => x + y, 0), 153,
    "مكتبة الشخصيات الحالية محفوظة دون حذف");
  const ld = a.player.level_dialogue;
  assert.equal(ld.level, 1); assert.equal(ld.chapter, "العودة");
  assert.equal(ld.from, "الحكيم"); assert.equal(ld.choices.length, 3);
  const r = await call(env, "/api/level-dialogue", { method: "POST", token: a.token,
    body: { level: 1, choice: 1 } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.data.dialogue.effects,
    { prestige: 3, power: 1, heat: -1, money: 0, loyalty: 4, prestige_earned: 3, prestige_before: 10, prestige_after: 13, prestige_capped: false, prestige_floored: false, gems: 3 });
  assert.equal(r.data.player.level_dialogue.id, "lvlx-1", "الموسع يكمل الحالي تناوبًا");
  const again = await call(env, "/api/level-dialogue", { method: "POST", token: a.token,
    body: { level: 1, id: "lvl-1", choice: 1 } });
  assert.equal(again.status, 400, "لا مكافأة مرتين لنفس المستوى");
  const skip = await call(env, "/api/level-dialogue", { method: "POST", token: a.token,
    body: { level: 60, choice: 0 } });
  assert.equal(skip.status, 400, "لا تخطي للتسلسل");
  assert.ok(r.data.player.prestige >= 10 && r.data.player.prestige <= 100);
  assert.ok(r.data.player.loyalty >= 0 && r.data.player.loyalty <= 100);
  assert.ok(r.data.player.heat >= 0);
  const page = await call(env, "/");
  assert.match(page.text, /openLevelDialogue/);
  assert.match(page.text, /حوار واحد لكل مستوى/);
});

test("v3.5 كل مسارات الحوار ترجع نتيجة كاملة والواجهة تعرضها دائمًا", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم النتائج", "نابولي");
  const fields = ["prestige", "power", "money", "heat", "loyalty"];
  const check = (r, label) => {
    assert.equal(r.res.status, 200, label);
    assert.ok(r.data.dialogue, label + " dialogue");
    assert.ok(r.data.dialogue.boss, label + " boss");
    assert.ok(r.data.dialogue.reply, label + " reply");
    for (const f of fields) assert.equal(typeof r.data.dialogue.effects[f], "number", label + " " + f);
    assert.ok(r.data.message, label + " message");
  };
  check(await call(env, "/api/scenario", { method: "POST", token: a.token, body: { choice: 0 } }), "scenario");
  const st = await call(env, "/api/state", { token: a.token });
  check(await call(env, "/api/char-dialogue", { method: "POST", token: a.token,
    body: { character: "roco", choice: 0, dialogue_id: st.data.dialogues.roco.id } }), "char");
  check(await call(env, "/api/level-dialogue", { method: "POST", token: a.token,
    body: { level: 1, choice: 0 } }), "level");
  const st2 = await call(env, "/api/state", { token: a.token });
  check(await call(env, "/api/challenge", { method: "POST", token: a.token,
    body: { challenge_id: st2.data.challenge.id, choice: 0 } }), "challenge");
  const page = await call(env, "/");
  for (const log of ["scenarioLog", "charLog", "challengeLog"]) {
    assert.match(page.text, new RegExp("appendDialogueError\\('" + log + "'"), log + " error rendered");
  }
  assert.equal((page.text.match(/queueResult\('/g) || []).length, 4, "result queued in all dialogue flows, shown on X");
  assert.match(page.text, /النتيجة: /);
  assert.match(page.text, /z-index:95/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});


test("v3.6 شاشة نتيجة عربية منفصلة وضبط شاشات وصور ونهار وخريطة مضيئة", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /id="resultOverlay"/);
  assert.match(page.text, /نتيجة القرار/);
  assert.match(page.text, /id="resultOk"[^>]*>موافق<\/button>/);
  assert.doesNotMatch(page.text, /resultTimer=setTimeout\(closeResult/); // v3.9: النتيجة لا تختفي تلقائيًا
  for (const label of ["الهيبة", "الدخل", "حرارة الشرطة", "الولاء", "القوة"]) {
    assert.ok(page.text.includes(label), label);
  }
  // تمرير داخلي وزر ثابت لا يغطي المحتوى
  assert.match(page.text, /\.panel-scroll,#listBody\{[^}]*overflow-y:auto/);
  assert.match(page.text, /\.panel-actions\{position:static/);
  assert.match(page.text, /max-height:calc\(100dvh - 16px\)/);
  // صور بلا تمديد: نسب ثابتة وcover للصور المفردة
  assert.match(page.text, /\.char-face\{[^}]*aspect-ratio:3\/4[^}]*background-size:500% auto/);
  assert.match(page.text, /\.char-card \.cf\{[^}]*aspect-ratio:4\/3[^}]*background-size:500% auto/);
  assert.match(page.text, /\.dlg-hero\{[^}]*background-size:contain/);
  assert.match(page.text, /\.item-card img\{[^}]*object-fit:cover/);
  assert.doesNotMatch(page.text, /\.char-face\{width:92px;min-height:112px[^}]*background-size:500% 100%/);
  // كتابة مبانٍ بلا خلفية + نهار فقط + خريطة مضيئة بلا تظليم
  assert.match(page.text, /\.b-label\{background:none!important;border:0!important/);
  assert.match(page.text, /function ambienceForHour\(h\)\{return 'day'\}/);
  assert.match(page.text, /#mapImg,#mapTiles img\{filter:brightness\(1\.13\)/);
  assert.match(page.text, /#vignette\{background:none!important;box-shadow:none!important\}/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.7 approved daylight map, no-label-bg, daylight screens", async () => {
  const html = await (await worker.fetch(new Request("https://dondaro.test/"), makeEnv())).text();
  assert.match(html, /map-v333-lo\.webp\?v=46/);
  assert.match(html, /daylight harmony/);
  assert.match(html, /\.b-label\{[^}]*background:none/);
  assert.doesNotMatch(html, /ambienceForHour\(\)\{[^}]*night/);
});

test("v3.8 gems: earn, spend rare/skill/speed, insufficient no deduct, saved", async () => {
  const env = makeEnv();
  const a = await register(env, "زعيم الجواهر", "نابولي");
  assert.equal(a.player.gems, 10);
  // insufficient rare item (plane 50) -> no deduct
  let r = await call(env, "/api/buy-item", { method: "POST", token: a.token, body: { item: "plane", pay: "gems" } });
  assert.equal(r.status, 400); assert.equal(r.data.code, "insufficient_gems");
  let st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.gems, 10);
  // earn from correct level dialogue
  r = await call(env, "/api/level-dialogue", { method: "POST", token: a.token, body: { level: 1, choice: 1 } });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.data.dialogue.effects.gems >= 1);
  const afterEarn = r.data.player.gems; assert.ok(afterEarn > 10);
  // spend on skill with gems (rank1 = 5)
  r = await call(env, "/api/upgrade-skill", { method: "POST", token: a.token, body: { character: "roco", branch: 0, pay: "gems" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.gems, afterEarn - 5 + 10); // +10 مكافأة رفع مستوى XP
  // speed building upgrade with gems (level1 = 3)
  const g = r.data.player.gems;
  r = await call(env, "/api/upgrade", { method: "POST", token: a.token, body: { building: "casino", pay: "gems" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.gems, g - 3);
  // saved
  st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.gems, g - 3);
  const html = await (await worker.fetch(new Request("https://dondaro.test/"), makeEnv())).text();
  assert.match(html, /id="gems"/); assert.match(html, /الجواهر/); assert.match(html, /map-v333-lo\.webp\?v=46/);
});

test("v3.10 الرسالة الخضراء 5 ثوانٍ فوق الشاشة ونتيجة القرار ثابتة حتى ✕", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /msgTimer=setTimeout\(hideMsg,5000\)/);
  assert.match(page.text, /#msg\{position:absolute;top:calc\(env\(safe-area-inset-top\) \+ 112px\)/);
  assert.match(page.text, /max-width:min\(92vw,430px\)/);
  assert.match(page.text, /#msg\.show\{opacity:1/);
  assert.doesNotMatch(page.text, /#msg\{position:absolute;bottom:64px/);
  assert.doesNotMatch(page.text, /setTimeout\(closeResult/);
  assert.match(page.text, /#resultPanel \.close-x\{width:50px;height:50px/);
  assert.match(page.text, /onclick="closeResult\(\)">✕<\/button>/);
  assert.match(page.text, /dialogueBusy\|\|pendingResult\|\|\(el\('resultOverlay'\)/); // toast لا يظهر فوق الحوار/النتيجة ولا يغطي ✕
  assert.match(page.text, /#msg\{[^}]*pointer-events:none/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.10 لوحة حوار ثابتة بلا قفزة ورسالة زعيم واحدة", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /#scenarioOverlay \.panel,#resultPanel,#listOverlay \.panel\.dialogue-panel\{height:min\(calc\(100dvh - 16px\),780px\)\}/);
  assert.doesNotMatch(page.text, /\.scrollIntoView\(/);
  assert.match(page.text, /function scrollLogInside\(log\)/);
  assert.match(page.text, /box\.scrollTo\(\{top:box\.scrollHeight,behavior:'smooth'\}\)/);
  assert.equal((page.text.match(/retypeSend\(bossMsg/g) || []).length, 4);
  assert.doesNotMatch(page.text, /await typeSend\('(?:scenarioLog|charLog|challengeLog)',(?:d|dlg)\.boss\)/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.11 الحوار يفضل مفتوح بعد الرد و✕ للنتيجة ثم للشاشة اللي وراها", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.equal((page.text.match(/queueResult\('/g) || []).length, 4); // سيناريو/شخصية/مستوى/تحدي
  assert.match(page.text, /onclick=\"closeDialogue\(\)\">موافق<\/button>/); // الانتقال للنتيجة بضغط موافق لا تلقائيًا
  assert.match(page.text, /function queueResult\(logId,actionsId,from,reply,effects,message\)/);
  assert.match(page.text, /appendReply\(logId,from\|\|'الرد'/); // الرد يظهر داخل الحوار
  assert.match(page.text, /ok-gold-btn/); assert.doesNotMatch(page.text, /reply-hint|الرد وصل/);
  assert.match(page.text, /function closeDialogue\(\)\{[\s\S]*?if\(pendingResult\)\{[\s\S]*?showResultScreen\(p\.from,p\.reply,p\.effects,p\.message,p\.returnTo\)/);
  assert.equal((page.text.match(/onclick="closeDialogue\(\)">✕/g) || []).length, 2);
  assert.match(page.text, /function closeResult\(\)\{[^}]*returnFromResult\(\)\}/);
  assert.match(page.text, /r\.type==='building'[\s\S]*?openBuilding\(r\.id\)/);
  assert.match(page.text, /r\.type==='events'[\s\S]*?openEvents\(\)/);
  assert.match(page.text, /موافق، ارجع للمبنى/); assert.match(page.text, /موافق، ارجع للأحداث/);
  assert.match(page.text, /msgTimer=setTimeout\(hideMsg,5000\)/); // خضراء 5 ثوانٍ
  assert.match(page.text, /if\(dialogueBusy\|\|pendingResult\|\|/); // لا تغطي ✕ أثناء الحوار/النتيجة
  assert.doesNotMatch(page.text, /setTimeout\(closeResult/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.11 كتابة الحوار غامقة واضحة بخط أكبر وتباين عالٍ", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /\.panel \.info-line\{color:#3a1208;font-size:15\.5px;font-weight:700/);
  assert.match(page.text, /\.panel \.char-name\{color:#7a0c1e;font-size:19px;font-weight:900\}/);
  assert.match(page.text, /\.panel-head h3\{color:#ffe9a8;font-size:20px;font-weight:900/);
  assert.match(page.text, /\.panel \.speech,\.panel \.dlg-bubble,\.panel \.chat-msg\{font-size:16\.5px[^}]*color:#fff8e1\}/);
  assert.match(page.text, /\.panel \.decision-btn\{font-size:16px;font-weight:900;color:#fff3d6;min-height:48px/);
  assert.match(page.text, /\.result-note\{color:#3a1208;font-size:15\.5px;font-weight:800\}/);
});

test("v3.11 ألوان نتيجة القرار أسود وذهبي وأحمر غامق", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /#resultPanel\{background:linear-gradient\(180deg,#0a0a0c,#17110a 55%,#0a0a0c\);border:2px solid #f5c542/);
  assert.match(page.text, /#resultPanel \.result-metric\{background:linear-gradient\(180deg,#5c0e1a,#2a060b\)/);
  assert.match(page.text, /\.ok-gold-btn\{[^}]*background:linear-gradient\(180deg,#fff3a6/);
});

test("v3.11 نموذج الحوار أسود وذهبي وأحمر غامق", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /#scenarioOverlay \.panel,#listOverlay \.panel\.dialogue-panel\{background:linear-gradient\(180deg,#0a0a0c/);
  assert.match(page.text, /#listOverlay \.panel\.dialogue-panel \.chat-msg\.out\{background:linear-gradient\(180deg,#5c0e1a/);
  assert.match(page.text, /#listOverlay \.panel\.dialogue-panel \.decision-btn\{[^}]*min-height:44px/);
});

test("v3.12 سحب الخريطة كامل لحواف السور بلا فراغ أسود", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /mapWorldW=Math\.max\(r\.width,r\.height\*1152\/2048\)/); assert.match(page.text, /CITY_X=0,CITY_Y=0,CITY_W=1,CITY_H=1/); assert.match(page.text, /mapMinScale=\(r\.width\/mapWorldW\)/);
  assert.match(page.text, /var mx=0,my=0/);
  assert.match(page.text, /mapTX=sw<=r\.width\?\(r\.width-sw\)\/2:Math\.min\(mx,Math\.max\(r\.width-sw-mx,mapTX\)\)/);
  assert.match(page.text, /mapTY=sh<=r\.height\?\(r\.height-sh\)\/2:Math\.min\(my,Math\.max\(r\.height-sh-my,mapTY\)\)/);
  assert.match(page.text, /map-v333-lo/); assert.doesNotMatch(page.text, /mapSurround|map-wide/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.13 وشوش الشخصيات كاملة بلا قص ولا تمديد", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /background-size:500% auto;background-repeat:no-repeat;background-position:'\+\(face\[1\]\*25\)/);
  assert.doesNotMatch(page.text, /background-size:500% (267|200)%/);
  assert.doesNotMatch(page.text, /background-size:cover;background-position:center top/);
  assert.match(page.text, /\.dlg-hero\{background-size:500% auto/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.14 موسع 60+7 فروع شرطية بشروط فعلية ومرة واحدة", async () => {
  const env = makeEnv(); const a = await register(env, "زعيم موسع");
  env.DB.rows.get(a.token).prestige = 92;
  let st = await call(env, "/api/state", { token: a.token });
  // هيبة 92 >= 70: فرع دون أدريان يظهر أولًا
  assert.equal(st.data.level_dialogue.id, "branch-0");
  assert.equal(st.data.level_dialogue.condition, "prestige>=70");
  let r = await call(env, "/api/level-dialogue", { method: "POST", token: a.token, body: { level: 47, id: "branch-0", choice: 0 } });
  assert.equal(r.status, 200, r.text);
  st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.level_dialogue.id, "lvl-1"); // الفرع لا يتكرر
  r = await call(env, "/api/level-dialogue", { method: "POST", token: a.token, body: { level: 1, id: "lvl-1", choice: 0 } });
  assert.equal(r.status, 200, r.text);
  st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.level_dialogue.id, "lvlx-1"); // الموسع يكمل الحالي تناوبًا
  assert.match(st.data.level_dialogue.title, /موسع/);
  r = await call(env, "/api/level-dialogue", { method: "POST", token: a.token, body: { level: 1, id: "lvlx-1", choice: 0 } });
  assert.equal(r.status, 200, r.text);
  r = await call(env, "/api/level-dialogue", { method: "POST", token: a.token, body: { level: 1, id: "lvlx-1", choice: 0 } });
  assert.equal(r.status, 400); // لا مكافأة مرتين
  // حرارة >= 70: فرع دييجو
  const row = env.DB.rows.get(a.token); row.heat = 80; row.prestige = 50;
  st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.level_dialogue.id, "branch-3");
  assert.equal(st.data.level_dialogue.condition, "heat>=70");
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.17 اختيار واحد بس والباقي يختفي فورًا في كل مسارات الحوار", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /function lockDialogueChoices\(actionsId\)\{[\s\S]*?dialogueChosen=true;[\s\S]*?actions\.innerHTML='';/);
  assert.equal((page.text.match(/lockDialogueChoices\('(?:scChoices|listActions)'\)/g) || []).length, 4); // سيناريو/مستوى+فرع/شخصية/تحدي
  assert.equal((page.text.match(/if\(dialogueBusy\|\|pendingResult\|\|dialogueChosen\)return;/g) || []).length, 4); // منع الضغط المزدوج
  assert.equal((page.text.match(/resetDialogueChoice\(\);/g) || []).length, 4);
  assert.doesNotMatch(page.text, /decision-btn'\)\.forEach\(function\(b\)\{b\.disabled=false\}\)/); // لا إعادة تفعيل بعد خطأ/تهدئة
  assert.match(page.text, /querySelectorAll\('\.dlg-choose'\)/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.18 صور الحوار ملائمة: بورتريه معقول ووش كامل بلا تكبير مقصوص", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /\.dlg-hero\{width:min\(112px,30vw\);height:auto;aspect-ratio:1\/2;margin-inline:auto;background-size:500% auto/);
  assert.match(page.text, /@media \(max-height:620px\)\{\.dlg-hero\{width:min\(84px,26vw\);height:auto\}\}/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.19 نص كريمي واضح على كل المربعات الحمرا والغامقة", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /\.applicant-card,\.skill-tree,\.skill-option,\.item-card,\.char-card,\.gang-member,\.gang-stat,\.crown-result,\.result-metric\{color:#fff8e1\}/);
  assert.match(page.text, /\.applicant-card \.info-line[^{]*\{color:#ffe9a8\}/);
  assert.match(page.text, /\.applicant-card \.char-name[^{]*\{color:#ffd968\}/);
  assert.match(page.text, /\.applicant-actions \.gold-btn\{[^}]*color:#fff3d6/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.20 تصميم المباني والحوار المعتمد أسود دهبي أحمر بكتابة كريمي", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /\.panel\{background:linear-gradient\(180deg,#0a0a0c,#17110a 55%,#0a0a0c\);border:2px solid #f5c542;color:#fff8e1/);
  assert.match(page.text, /\.panel \.info-line\{color:#ffe9a8\}/);
  assert.match(page.text, /\.char-face,\.dlg-hero\{border:2px solid #f5c542;border-radius:90px 90px 16px 16px/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.21 ضبط شامل: بورتريه وش كامل ومساحات وأزرار داخل الشاشة", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /\.char-row\{grid-template-columns:clamp\(84px,26vw,104px\)/);
  assert.match(page.text, /\.char-face\{aspect-ratio:1\/2\}/);
  assert.match(page.text, /\.panel-scroll,#listBody\{overflow-y:auto;overflow-x:hidden;min-height:0\}/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.22 خريطة كاملة بلا فراغ بني: امتداد محيطي وتوسيع", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /id="mapImg" src="\/img\/map-v333-lo\.webp\?v=46"/);
  assert.doesNotMatch(page.text, /mapSurround|map-wide/);
  assert.match(page.text, /#mapBackdrop\{display:none\}/);
  assert.doesNotMatch(page.text, /blur\(10px\)/);
  assert.match(page.text, /mapWorldW=Math\.max\(r\.width,r\.height\*1152\/2048\);mapWorldH=mapWorldW\*2048\/1152/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.23 درجات قوات T1-T4 بمسمياتنا مقفولة بقفل وسعة معسكر", async () => {
  const env = makeEnv(); const { token, player } = await register(env);
  const bikers = player.buildings.find((b) => b.id === "bikers");
  const mercs = player.buildings.find((b) => b.id === "mercenaries");
  assert.equal(bikers.units.length, 8); assert.equal(mercs.units.length, 8);
  assert.deepEqual([...new Set(bikers.units.map((u) => u.tier))], [1, 2, 3, 4]);
  assert.ok(bikers.units.filter((u) => u.tier > 1).every((u) => u.unlocked === false));
  assert.equal(player.camp_capacity, 500); assert.equal(player.camp_used, 0);
  const locked = await call(env, "/api/train", { method: "POST", token,
    body: { building: "bikers", units: { "صقور الأسفلت": 1 } } });
  assert.equal(locked.status, 400); assert.match(locked.data.error, /مقفولة/);
  const page = await call(env, "/");
  assert.match(page.text, /tier-card/); assert.match(page.text, /سعة المعسكر/);
  assert.match(page.text, /الأعضاء T/);
});

test("v3.23 فصل مقدمة ومهام ومكافآت مرة واحدة واستيلاء على الدراجين", async () => {
  const env = makeEnv(); const { token, player } = await register(env);
  assert.equal(player.chapter.title, "الفصل الأول: العودة");
  assert.equal(player.chapter.current, "palace2");
  const early = await call(env, "/api/chapter-mission", { method: "POST", token,
    body: { id: "palace2", action: "claim" } });
  assert.equal(early.status, 400);
  await call(env, "/api/upgrade", { method: "POST", token, body: { building: "palace" } });
  const claim = await call(env, "/api/chapter-mission", { method: "POST", token,
    body: { id: "palace2", action: "claim" } });
  assert.equal(claim.status, 200, claim.text);
  assert.ok(claim.data.player.chapter.missions.find((m) => m.id === "palace2").claimed);
  const again = await call(env, "/api/chapter-mission", { method: "POST", token,
    body: { id: "palace2", action: "claim" } });
  assert.equal(again.status, 400);
  const earlyTake = await call(env, "/api/chapter-mission", { method: "POST", token,
    body: { action: "takeover", choice: 1 } });
  assert.equal(earlyTake.status, 400);
  await call(env, "/api/train", { method: "POST", token,
    body: { building: "bikers", units: { "الدراجين": 20 } } });
  const claim2 = await call(env, "/api/chapter-mission", { method: "POST", token,
    body: { id: "train20", action: "claim" } });
  assert.equal(claim2.status, 200, claim2.text);
  const take = await call(env, "/api/chapter-mission", { method: "POST", token,
    body: { action: "takeover", choice: 1 } });
  assert.equal(take.status, 200, take.text);
  assert.equal(take.data.player.chapter.takeover_done, true);
  assert.match(take.data.dialogue.reply, /المجمع/);
  const take2 = await call(env, "/api/chapter-mission", { method: "POST", token,
    body: { action: "takeover", choice: 0 } });
  assert.equal(take2.status, 400);
  const page = await call(env, "/");
  assert.match(page.text, /missionBar/); assert.match(page.text, /quest-mark/);
  assert.match(page.text, /quest-finger/); assert.match(page.text, /اذهب/);
  assert.match(page.text, /startTakeover/);
});

test("v3.23 حوار سينمائي وكاميرا أقرب وتطير وأشخاص يتقابلون", async () => {
  const env = makeEnv(); const page = await call(env, "/");
  assert.match(page.text, /cine-stage/); assert.match(page.text, /cine-char/);
  assert.match(page.text, /cine-bar/); assert.match(page.text, /cine-paper/);
  assert.match(page.text, /cine-next/); assert.match(page.text, /playCinematic/);
  assert.match(page.text, /<b>أنا:<\/b>/);
  assert.match(page.text, /flyToBuilding/);
  assert.match(page.text, /people3d/);
  assert.match(page.text, /citizen-male\.glb/);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});

test("v3.24 زوم افتراضي وحوار كامل واستلام مكافأة من الشريط", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /mapWorldH=mapWorldW\*2048\/1152/);
  assert.match(page.text, /mapScale>1\.7/);
  assert.match(page.text, /map-v333-t'\+i\+'\.webp\?v=46/);
  assert.match(page.text, /ok-gold-btn/); assert.doesNotMatch(page.text, /reply-hint|الرد وصل/);
  assert.doesNotMatch(page.text, /الرد وصل|reply-hint/); assert.match(page.text, /ok-gold-btn/);
  assert.match(page.text, /#listActions\{position:static/);
  assert.match(page.text, /\.char-card span\{display:block;background:linear-gradient\(180deg,#5c0e1a,#2a060b\);color:#fff3d6/);
  assert.match(page.text, /missionBarBtn/);
  assert.match(page.text, /claimMission\(m\.id,true\)/);
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "Claim", city: "نابولي" } });
  const tok = reg.data.token;
  // قصر مستوى 1: الاستلام مرفوض قبل الإكمال
  const early = await call(env, "/api/chapter-mission", { method: "POST", token: tok, body: { id: "palace2", action: "claim" } });
  assert.equal(early.res.status, 400);
  const up = await call(env, "/api/upgrade", { method: "POST", token: tok, body: { building: "palace" } });
  assert.equal(up.res.status, 200);
  const before = up.data.player;
  assert.equal(before.chapter.current, "palace2");
  assert.equal(before.chapter.missions[0].done, true);
  const claim = await call(env, "/api/chapter-mission", { method: "POST", token: tok, body: { id: "palace2", action: "claim" } });
  assert.equal(claim.res.status, 200);
  assert.equal(claim.data.player.money, before.money + 800);
  assert.equal(claim.data.player.gems, before.gems + 2 + 10); // مكافأة مهمة + رفع مستوى
  assert.equal(claim.data.player.prestige, before.prestige + 1);
  assert.deepEqual(before.chapter.missions.slice(0, 3).map((m) => [m.stage, m.difficulty, m.reward.money, m.reward.gems, m.reward.prestige]),
    [[1, "سهلة", 800, 2, 1], [2, "متوسطة", 1600, 4, 2], [3, "رئيسية صعبة", 3200, 8, 3]]);
  assert.equal(claim.data.player.chapter.missions[0].claimed, true);
  assert.equal(claim.data.player.chapter.current, "train20");
  const again = await call(env, "/api/chapter-mission", { method: "POST", token: tok, body: { id: "palace2", action: "claim" } });
  assert.equal(again.res.status, 400);
  const afterAgain = await call(env, "/api/state", { token: tok });
  assert.equal(afterAgain.data.money, claim.data.player.money);
  assert.equal(afterAgain.data.gems, claim.data.player.gems);
  assert.equal(afterAgain.data.prestige, claim.data.player.prestige);
});

test("v3.25 مستوى XP لحد 60 وتسلسل مهام وحدود ورشوة وشجرة مهارات ظاهرة", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  // أشخاص 3D: نفس تحويل الخريطة، بلا زوم مستقل للكانفس
  assert.match(page.text, /people3d/);
  assert.match(page.text, /mapTX\+\(w\.x\/100\)\*mapWorldW\*mapScale/);
  assert.match(page.text, /function getHumanDimensions\(displayedMapWidth, variant\)/);
  assert.match(page.text, /GLTFLoader/);
  assert.match(page.text, /AnimationMixer/);
  assert.doesNotMatch(page.text, /class="walker/);
  // شجرة المهارات داخل كارت الشخصية فعلًا
  assert.match(page.text, /skillTreeHtml\(c\)/);
  assert.match(page.text, /payBribe/);
  const noName = await call(env, "/api/register", { method: "POST", body: { name: "  ", city: "نابولي" } });
  assert.equal(noName.status, 400);
  const { token, player } = await register(env);
  assert.equal(player.level, 1); assert.equal(player.xp, 0); assert.ok(player.xp_next > 0);
  const badLang = await call(env, "/api/language", { method: "POST", token, body: { lang: "xx" } });
  assert.equal(badLang.status, 400);
  const bribe0 = await call(env, "/api/bribe", { method: "POST", token, body: {} });
  assert.equal(bribe0.status, 400);
  // استيلاء ومكافأة مرحلة 3 قبل الترتيب مرفوضين
  const take = await call(env, "/api/chapter-mission", { method: "POST", token, body: { action: "takeover", choice: 1 } });
  assert.equal(take.status, 400);
  const claim3 = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: "takeover", action: "claim" } });
  assert.equal(claim3.status, 400);
  // XP بيزيد من اللعب والمستوى بيتحرك
  const up = await call(env, "/api/upgrade", { method: "POST", token, body: { building: "palace" } });
  assert.equal(up.status, 200, up.text);
  assert.ok(up.data.player.xp >= 30);
  const sc = await call(env, "/api/scenario", { method: "POST", token, body: { choice: 0 } });
  assert.equal(sc.status, 200, sc.text);
  assert.ok(sc.data.player.xp > up.data.player.xp);
});

test("v3.26 سلسلة مهام فصل أول كامل وبداية الثاني وانتقال فوري وحجم أشخاص صغير", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /function getHumanDimensions\(displayedMapWidth, variant\)/); // إصلاح لقطة محمد: الشخص كان عملاقًا
  assert.match(page.text, /ابدأ الاستيلاء/);
  assert.match(page.text, /startDecisionMission/);
  const { token, player } = await register(env);
  const ms = player.chapter.missions;
  assert.equal(ms.length, 17);
  assert.equal(ms.filter((m) => m.chapter === 1).length, 10);
  assert.equal(ms.filter((m) => m.chapter === 2).length, 7);
  assert.ok(ms.every((m) => m.title && m.desc && m.char && m.target > 0 && m.reward.money > 0));
  assert.equal(player.chapter.current, "palace2");
  assert.equal(ms[1].locked, true);
  // مكافأة خارج الترتيب مرفوضة حتى لو الهدف متحقق لاحقًا
  const outOfOrder = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: "hospital2", action: "claim" } });
  assert.equal(outOfOrder.status, 400);
  // قرار مجلس العائلة قبل دوره مرفوض
  const earlyDecision = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: "council1", action: "decision", choice: 0 } });
  assert.equal(earlyDecision.status, 400);
  // امشِ بالترتيب: قصر، تدريب، استيلاء، ثم الشريط ينتقل فورًا للي بعدها
  await call(env, "/api/upgrade", { method: "POST", token, body: { building: "palace" } });
  let r = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: "palace2", action: "claim" } });
  assert.equal(r.data.player.chapter.current, "train20");
  await call(env, "/api/train", { method: "POST", token, body: { building: "bikers", units: { "الدراجين": 20 } } });
  r = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: "train20", action: "claim" } });
  assert.equal(r.data.player.chapter.current, "takeover");
  r = await call(env, "/api/chapter-mission", { method: "POST", token, body: { action: "takeover", choice: 0 } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.chapter.current, "takeover"); // لسه استلام المكافأة
  assert.equal(r.data.player.chapter.missions.find((m) => m.id === "takeover").done, true);
  r = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: "takeover", action: "claim" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.chapter.current, "listen_family"); // انتقال فوري، الشريط ما يثبتش
  const again = await call(env, "/api/chapter-mission", { method: "POST", token, body: { id: "takeover", action: "claim" } });
  assert.equal(again.status, 400); // ما ترجعش ولا تتاخد مرتين
});


test("خريطة نظيفة وبوابات أشخاص حتمية بلا عشوائية", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /map-v333-lo\.webp\?v=46/);
  assert.match(page.text, /map-v333-t'\+i\+'\.webp\?v=46/);
  assert.doesNotMatch(page.text, /mapSurround|map-wide/);
  assert.match(page.text, /PEOPLE_GATES/);
  assert.match(page.text, /PeopleGateSim/);
  assert.doesNotMatch(page.text, /WALK_NODES|WALK_EDGES|peoplePathsClear/);
  assert.doesNotMatch(page.text, /pause=2\.4/);
  await env.DONDARO_KV.put("img:map-v333-lo", new Uint8Array([1,2,3]));
  const img = await worker.fetch(new Request("http://localhost/img/map-v333-lo.webp"), env);
  assert.equal(img.status, 200);
  const health = await call(env, "/api/health");
  assert.equal(health.data.version, "cloudflare-v3.38-calm-intro-integration");
});


test("زر موافق الذهبي الكبير في كل الحوارات وبلا كلام أخضر", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /\.ok-gold-btn\{[^}]*min-height:76px[^}]*border-radius:999px/);
  assert.match(page.text, /actions\.innerHTML='<button class="ok-gold-btn" type="button" onclick="closeDialogue\(\)">موافق<\/button>'/);
  assert.match(page.text, /id="resultOk"[^>]*>موافق<\/button>/);
  assert.match(page.text, /class="ok-gold-btn" type="button" onclick="nextCine\(\)">موافق<\/button>/);
  assert.doesNotMatch(page.text, /reply-hint|الرد وصل — دوس/);
});

test("الكروت المعتمدة: 23 شخصية بصورة مستقلة والشيف بزي شيف", async () => {
  const r = await worker.fetch(new Request("https://x/"), { DONDARO_KV: new FakeKV(), DB: new FakeD1() });
  const html = await r.text();
  const imgs = [...html.matchAll(/faceImg:'\/img\/hero-([a-z]+)-v342\.webp/g)].map(m=>m[1]);
  assert.equal(imgs.length, 23);
  assert.equal(new Set(imgs).size, 23);
  assert.ok(imgs.includes("chef") && imgs.includes("sofia") && imgs.includes("clara") && imgs.includes("gabriel") && imgs.includes("armsdealer"));
  assert.ok(!/faceImg:'\/img\/(roco|victor|diego|volkov|wise)\.webp/.test(html));
});


test("v3.31 تصميم الكارت الأصفر على كل الشاشات", async () => {
  const r = await worker.fetch(new Request("https://x/"), { DONDARO_KV: new FakeKV(), DB: new FakeD1() });
  const html = await r.text();
  assert.match(html, /v3\.31 التصميم المعتمد المقتبس من الكارت الأصفر/);
  assert.match(html, /--y-yellow:#ffd23e/);
  assert.match(html, /\.panel-head h3::before\{content:"❧ "/);
  assert.match(html, /\.char-card,\.item-card/);
  assert.match(html, /\.side-btn\.gang-btn\{background:radial-gradient/);
});

test("v3.32 صور كاملة ووجهات مهمات وأزرار مباني بلا تداخل", async () => {
  const env = makeEnv();
  const page = await call(env, "/");
  assert.match(page.text, /v3\.32 إصلاح لقطات موبايل محمد/);
  assert.match(page.text, /\.cine-stage\{display:flex;flex-direction:column/);
  assert.match(page.text, /\.cine-bar\{position:static/);
  assert.match(page.text, /\.skill-option b\{color:#6b4500/);
  assert.doesNotMatch(page.text, /🎴 كارت/);
  assert.match(page.text, /function missionDest\(m\)/);
  assert.match(page.text, /روح للمتجر/);
  assert.match(page.text, /goMissionById/);
  assert.doesNotMatch(page.text, /btn\.onclick=function\(\)\{startTakeover\(\)\}/);
  // مستطيلات أزرار المباني لا تتداخل
  const spots=[...page.text.matchAll(/\b(palace|training|bikers|mercenaries|hospital|garage|range|tower|casino|bank|port|police|court|training_center|residence|heliport|market|workshop|fuel|safehouse|weapons|prison|power|station):\{x:([\d.]+),y:([\d.]+),w:([\d.]+),h:([\d.]+)/g)]
    .map(m=>({id:m[1],x:+m[2],y:+m[3],w:+m[4],h:+m[5]}));
  assert.equal(spots.length,24);
  for(let i=0;i<spots.length;i++)for(let j=i+1;j<spots.length;j++){
    const a=spots[i],b=spots[j];
    const overlap=a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
    assert.equal(overlap,false,a.id+" overlaps "+b.id);
  }
  const reg = await call(env, "/api/register", { method: "POST", body: { name: "وجهات", city: "نابولي" } });
  const items = reg.data.player.chapter.missions.filter(m=>m.type==="items");
  assert.equal(items.length,2);
  assert.ok(items.every(m=>m.dest==="shop"));
});

test("v3.33 خريطة طولية 24 مبنى والمباني الجديدة مقفولة بلا دخل أو تطوير", async () => {
  const env = makeEnv();
  const { token, player } = await register(env, "زعيم الخريطة", "نابولي");
  assert.equal(player.buildings.length, 24);
  assert.equal(player.income_per_hour, 3105);
  const future = player.buildings.filter((b) => b.future);
  assert.equal(future.length, 11);
  assert.ok(future.every((b) => b.income === 0 && b.locked && b.locked_until >= 30));
  const page = await call(env, "/");
  assert.match(page.text, /map-v333-lo\.webp\?v=46/);
  assert.match(page.text, /v3\.33 خلفيات كل الشاشات/);
  for (const name of ["مركز التدريب","المسكن","مهبط الطائرات","السوق","ورشة السيارات","محطة الوقود","البيت الآمن","مخزن السلاح","السجن","محطة الكهرباء","محطة القطار"])
    assert.ok(page.text.includes(name), name);
  for (const name of ["صالة الضيافة","الفندق","المسرح","الخزنة","مغسلة الأموال","النادي الليلي"])
    assert.ok(!page.text.includes(name), name + " مؤجل");
  const up = await call(env, "/api/upgrade", { method: "POST", token, body: { building: "market" } });
  assert.equal(up.status, 400);
  assert.match(up.data.error, /مقفول/);
});
