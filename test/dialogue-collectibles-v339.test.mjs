import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/worker.js";

class FakeKV {
  constructor() { this.map = new Map(); }
  async get(key, options) {
    if (!this.map.has(key)) return null;
    const value = this.map.get(key);
    if (options?.type === "arrayBuffer") {
      if (value instanceof ArrayBuffer) return value;
      if (value instanceof Uint8Array) return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
      return new TextEncoder().encode(String(value)).buffer;
    }
    return typeof value === "string" ? value : new TextDecoder().decode(value);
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
  let data = null; try { data = JSON.parse(text); } catch { data = text; }
  return { res, status: res.status, data, text };
}
async function register(env, name = "زعيم v3.39") {
  const r = await call(env, "/api/register", { method: "POST", body: { name } });
  assert.equal(r.status, 200, r.text);
  return r.data;
}
function seed(env, token, patch) {
  const row = env.DB.rows.get(token);
  Object.assign(row, patch.row || {});
  if (patch.state) {
    const state = JSON.parse(row.state);
    Object.assign(state, patch.state);
    row.state = JSON.stringify(state);
  }
  return row;
}

test("v3.39 dialogue: approved after-reply layout, no giant bubbles or covering OK", async () => {
  const ui = await readFile(new URL("../src/ui.html", import.meta.url), "utf8");
  assert.match(ui, /v3\.39 نموذج «بعد انبثاق الرد»/);
  assert.match(ui, /#listOverlay \.panel\.dialogue-panel #listActions,#scenarioOverlay #scChoices\{[^}]*position:static!important/);
  assert.match(ui, /#listOverlay \.panel\.dialogue-panel \.chat-msg[^}]*min-height:0!important/);
  assert.match(ui, /background-size:contain!important/);
  assert.match(ui, /#listActions \.ok-gold-btn[^}]*position:static!important[^}]*width:100%!important/);
  assert.doesNotMatch(ui, /msg\.style\.minHeight=Math\.min\(150/);
  const queue = ui.slice(ui.indexOf("function queueResult"), ui.indexOf("function closeDialogue"));
  assert.ok(queue.indexOf("actions.innerHTML") < queue.indexOf("appendReply"), "OK enters layout before reply");
  assert.match(ui, /requestAnimationFrame\(function\(\)\{requestAnimationFrame/);
});

test("v3.39 collectibles catalog: exact prices, unlocks, caps, costs and images", async () => {
  const env = makeEnv();
  const { player } = await register(env);
  const expected = {
    watch: [12000, 1, 5, null, [2000,2500,3000,3500]],
    gun: [20000, 5, 5, null, [3000,4000,5000,6000]],
    horse: [30000, 10, 5, null, [5000,6000,7000,8500]],
    lion: [45000, 15, 5, null, [7000,9000,10500,13000]],
    car: [70000, 20, 7, null, [10000,12000,14000,17000,20500,24500]],
    heli: [140000, 30, 7, 40, [19500,23500,28000,34000,40500,49000]],
    yacht: [240000, 40, 10, 70, [24000,28000,32500,37500,43500,50500,58500,68000,78500]],
    plane: [450000, 50, 10, 120, [45000,52000,60500,70000,81500,94500,109500,127000,147500]],
  };
  assert.equal(player.items.length, 8);
  assert.equal(player.item_prestige_cap, 24);
  for (const item of player.items) {
    const [price, unlock, max, gems, costs] = expected[item.id];
    assert.equal(item.price, price, item.id);
    assert.equal(item.unlock_level, unlock, item.id);
    assert.equal(item.max_level, max, item.id);
    assert.equal(item.gem_price, gems, item.id);
    assert.deepEqual(item.upgrade_costs, costs, item.id);
    assert.equal(item.level_desc.length, max, item.id);
    assert.equal(item.image, `/img/item-${item.id}-l1.webp?v=41`);
  }
  assert.equal(player.items.reduce((n, i) => n + i.max_level, 0), 54);
});

test("v3.39 collectibles: unlock, cash/gems purchase, money-only upgrade, caps, no deduct on reject", async () => {
  const env = makeEnv();
  const a = await register(env);
  let r = await call(env, "/api/buy-item", { method: "POST", token: a.token, body: { item: "gun" } });
  assert.equal(r.status, 400); assert.equal(r.data.code, "item_locked");
  r = await call(env, "/api/buy-item", { method: "POST", token: a.token, body: { item: "watch", pay: "gems" } });
  assert.equal(r.status, 400); assert.equal(r.data.code, "gems_not_accepted");
  let st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.money, 10000); assert.equal(st.data.gems, 10);

  seed(env, a.token, { row: { money: 100000, level: 30 }, state: { gems: 50, xp: 10000 } });
  r = await call(env, "/api/buy-item", { method: "POST", token: a.token, body: { item: "heli", pay: "gems" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.gems, 10);
  assert.equal(r.data.player.items.find(i => i.id === "heli").level, 1);
  r = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "heli", pay: "gems" } });
  assert.equal(r.status, 400); assert.equal(r.data.code, "upgrade_money_only");
  st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.money, 100000); assert.equal(st.data.gems, 10);
  r = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "heli" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.money, 80500);
  assert.equal(r.data.player.items.find(i => i.id === "heli").image, "/img/item-heli-l2.webp?v=41");

  seed(env, a.token, { state: { items: ["watch"], item_levels: { watch: 5 } } });
  r = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "watch" } });
  assert.equal(r.status, 400); assert.equal(r.data.code, "item_max_level");
});

test("v3.39 migration: ownership, legacy level and prestige preserved idempotently", async () => {
  const env = makeEnv();
  const a = await register(env);
  seed(env, a.token, {
    row: { money: 77777, prestige: 63, level: 31 },
    state: {
      items: ["watch", "plane", "unknown"],
      item_levels: { watch: 8, plane: 10, unknown: 9 },
      item_balance_version: undefined,
      item_prestige_total: undefined,
      item_prestige_awards: undefined,
    },
  });
  let st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.status, 200, st.text);
  const watch = st.data.items.find(i => i.id === "watch");
  assert.equal(watch.owned, true);
  assert.equal(watch.level, 8);
  assert.equal(watch.display_level, "8/5");
  assert.equal(watch.legacy, true);
  assert.equal(watch.image, "/img/item-watch-l5.webp?v=41");
  assert.equal(st.data.money, 77777);
  assert.equal(st.data.prestige, 63);
  // old contribution: watch 1 + 7 upgrades, plane 3 + 9 upgrades = 20
  assert.equal(st.data.item_prestige_total, 20);
  const stored1 = env.DB.rows.get(a.token).state;
  st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.item_prestige_total, 20);
  assert.equal(env.DB.rows.get(a.token).state, stored1, "state read does not rewrite migration");
  const r = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "watch" } });
  assert.equal(r.status, 400); assert.equal(r.data.code, "item_legacy_level");
  st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.money, 77777);
  assert.equal(st.data.items.find(i => i.id === "watch").level, 8);
});

test("v3.39 prestige cap +24: milestone after cap gives badge and 5 gems once", async () => {
  const env = makeEnv();
  const a = await register(env);
  seed(env, a.token, {
    row: { money: 100000, prestige: 50, level: 50 },
    state: {
      gems: 20, xp: 20000,
      items: ["car"], item_levels: { car: 6 },
      item_balance_version: 2, item_prestige_total: 24,
      item_prestige_awards: { "buy:car": true, "upgrade:car:4": true },
      item_badges: [],
    },
  });
  let r = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "car" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.player.prestige, 50);
  assert.equal(r.data.player.gems, 25);
  assert.equal(r.data.player.item_prestige_total, 24);
  assert.ok(r.data.player.item_badges.some(b => b.includes("السيارة المصفحة")));
  r = await call(env, "/api/upgrade-item", { method: "POST", token: a.token, body: { item: "car" } });
  assert.equal(r.status, 400);
  const st = await call(env, "/api/state", { token: a.token });
  assert.equal(st.data.gems, 25, "badge gems are not repeated");
});

test("v3.39 item level image route is whitelisted and bounded by cap", async () => {
  const env = makeEnv();
  const webp = new Uint8Array([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50]);
  await env.DONDARO_KV.put("img:item-watch-l5", webp);
  let res = await worker.fetch(new Request("http://localhost/img/item-watch-l5.webp?v=41"), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Content-Type"), "image/webp");
  res = await worker.fetch(new Request("http://localhost/img/item-watch-l6.webp?v=41"), env);
  assert.equal(res.status, 404);
  res = await worker.fetch(new Request("http://localhost/img/item-plane-l10.webp?v=41"), env);
  assert.equal(res.status, 404, "whitelisted but absent in fake KV");
});

test("v3.40 collectibles: full image slot, name/level/prestige only, upgrade keeps item anchored", async () => {
  const ui = await readFile(new URL("../src/ui.html", import.meta.url), "utf8");
  assert.match(ui, /v3\.40 صور المقتنيات/);
  assert.match(ui, /\.item-card img\{width:100%!important;height:auto!important;aspect-ratio:4\/3!important;object-fit:cover!important/);
  const shop = ui.slice(ui.indexOf("function openShop"), ui.indexOf("async function openBoard"));
  const possessions = ui.slice(ui.indexOf("function openPossessions"), ui.indexOf("async function upgradeItem"));
  for (const section of [shop, possessions]) {
    assert.match(section, /data-item-id/);
    assert.match(section, /<small>المستوى /);
    assert.match(section, /<small>هيبة \+/);
    assert.doesNotMatch(section, /level_desc|next_level_desc|الشكل الجاي|التطوير لمستوى|من غير هيبة إضافية/);
  }
  assert.match(ui, /function captureItemAnchor\(id\)/);
  assert.match(ui, /function restoreItemAnchor\(anchor\)/);
  assert.match(ui, /var anchor=captureItemAnchor\(id\);keepListScroll=true;var j=await act\('\/api\/upgrade-item'/);
  assert.match(ui, /if\(j\)openPossessions\(anchor\)/);
  assert.match(ui, /if\(box&&!keepListScroll\)\{/);
});

test("v3.40 fixed lion/yacht images are embedded and served without KV", async () => {
  const env = makeEnv();
  for (const name of ["item-lion-l2.webp", "item-yacht-l3.webp"]) {
    const expected = await readFile(new URL("../assets/collectibles-levels/" + name, import.meta.url));
    const res = await worker.fetch(new Request("http://localhost/img/" + name + "?v=41"), env);
    assert.equal(res.status, 200, name);
    assert.equal(res.headers.get("Content-Type"), "image/webp");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), expected, name);
  }
});
