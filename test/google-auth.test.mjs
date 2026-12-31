// ربط Google/Gmail: OAuth بلا كلمة سر، منع ربط مكرر، جلسة آمنة.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";

class SqliteD1 {
  constructor() {
    this.db = new DatabaseSync(":memory:");
    this.db.exec("CREATE TABLE players (token TEXT PRIMARY KEY, id TEXT, name TEXT, city TEXT," +
      " level INTEGER, money INTEGER, prestige INTEGER, heat INTEGER, state TEXT, created INTEGER)");
  }
  prepare(sql) {
    const db = this.db; let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async run() { const r = db.prepare(sql).run(...args);
        return { success: true, meta: { changes: Number(r.changes) } }; },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
    };
    return stmt;
  }
}
const ENV = () => ({ DB: new SqliteD1(), GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" });
async function call(env, path, { method="GET", body, token, cookie } = {}) {
  const res = await worker.fetch(new Request("https://preview.test"+path, {
    method, redirect: "manual",
    headers: { "Content-Type":"application/json",
      ...(token?{Authorization:"Bearer "+token}:{}), ...(cookie?{Cookie:cookie}:{}) },
    body: body ? JSON.stringify(body) : undefined,
  }), env);
  return { status: res.status, headers: res.headers, data: await res.json().catch(()=>null) };
}
function stubGoogle(sub="sub-123", email="boss@gmail.com", opts={}) {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
      if (opts.verifyStatus) return new Response("bad", { status: opts.verifyStatus });
      const now = Math.floor(Date.now()/1000);
      return Response.json({ aud:"test-client", iss:"https://accounts.google.com", sub, email,
        email_verified:"true", iat: now-60, exp: now+3600,
        nonce: globalThis.__oauthNonce, ...(opts.claims||{}) });
    }
    if (u.startsWith("https://oauth2.googleapis.com/token")) {
      if (opts.exchangeStatus) return new Response("bad", { status: opts.exchangeStatus });
      return Response.json(opts.tokenResponse || { id_token: "fake", token_type: "Bearer" });
    }
    return orig(url);
  };
  return () => { globalThis.fetch = orig; };
}
function setCookies(headers) {
  return typeof headers.getSetCookie === "function" ? headers.getSetCookie()
    : [headers.get("set-cookie")].filter(Boolean);
}
function cookiePair(headers, name) {
  const c = setCookies(headers).find((x) => x.startsWith(name + "=") && !x.startsWith(name + "=;"));
  return c ? c.split(";")[0] : null;
}
async function startFlow(env, startPath, token) {
  const start = await call(env, startPath, { method:"POST", body:{}, token });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  const u = new URL(start.data.url);
  assert.equal(u.searchParams.get("redirect_uri"), "https://preview.test/auth/google/callback");
  assert.ok(u.searchParams.get("state")); assert.ok(u.searchParams.get("nonce"));
  globalThis.__oauthNonce = u.searchParams.get("nonce");
  const oauthCookie = cookiePair(start.headers, "dondaro_oauth");
  assert.ok(oauthCookie, "start must bind flow to browser cookie");
  const raw = setCookies(start.headers).join(" ");
  assert.match(raw, /HttpOnly/); assert.match(raw, /Secure/); assert.match(raw, /SameSite=Lax/);
  return { state: u.searchParams.get("state"), oauthCookie, start };
}
async function startAndCallback(env, startPath, token, opts={}) {
  const f = await startFlow(env, startPath, token);
  const cookie = opts.omitCookie ? undefined : (opts.cookie ?? f.oauthCookie);
  return call(env, "/auth/google/callback?code=abc&state="+f.state, { cookie });
}

test("من غير إعداد OAuth: رسالة إعداد واضحة 501", async () => {
  const env = { DB: new SqliteD1() };
  const r = await call(env, "/api/auth/google/login-start", { method:"POST", body:{} });
  assert.equal(r.status, 501); assert.equal(r.data.code, "google_setup_needed");
});

test("ربط Google بالتقدم، دخول لاحق بجلسة، منع ربط نفس Google بحسابين، إلغاء ربط", async () => {
  const restore = stubGoogle();
  try {
    const env = ENV();
    const reg = await call(env, "/api/register", { method:"POST", body:{ name:"زعيم جوجل" } });
    assert.equal(reg.status, 200); assert.equal(reg.data.player.google_linked, false);
    const cb = await startAndCallback(env, "/api/auth/google/link-start", reg.data.token);
    assert.equal(cb.status, 302); assert.match(cb.headers.get("location"), /google=linked/);
    const cookie = setCookies(cb.headers).join(" "); assert.match(cookie, /dondaro_session=/);
    assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/);
    assert.match(cookie, /dondaro_oauth=;.*Max-Age=0/); // كوكي الربط المؤقت اتحذف
    const st = await call(env, "/api/state", { token: reg.data.token });
    assert.equal(st.data.google_linked, true); assert.equal(st.data.google_email, "boss@gmail.com");
    assert.equal(st.data.money, 10000); // التقدم محفوظ
    // دخول من جهاز تاني: جلسة كوكي بلا توكن محلي
    const login = await startAndCallback(env, "/api/auth/google/login-start");
    assert.match(login.headers.get("location"), /google=login/);
    const sess = cookiePair(login.headers, "dondaro_session"); assert.ok(sess);
    const st2 = await call(env, "/api/state", { cookie: sess });
    assert.equal(st2.status, 200); assert.equal(st2.data.name, "زعيم جوجل");
    // حساب تاني يحاول ربط نفس Google
    const reg2 = await call(env, "/api/register", { method:"POST", body:{ name:"زعيم تاني" } });
    const cb2 = await startAndCallback(env, "/api/auth/google/link-start", reg2.data.token);
    assert.match(cb2.headers.get("location"), /already-linked/);
    // state غلط مرفوض
    const bad = await call(env, "/auth/google/callback?code=abc&state=wrong");
    assert.match(bad.headers.get("location"), /google=error/);
    // إلغاء الربط
    const un = await call(env, "/api/auth/google/unlink", { method:"POST", body:{}, token: reg.data.token });
    assert.equal(un.data.google_linked, false);
    const login2 = await startAndCallback(env, "/api/auth/google/login-start");
    assert.match(login2.headers.get("location"), /not-linked/);
  } finally { restore(); }
});


test("Login CSRF: عودة من متصفح تاني أو بلا كوكي مرفوضة وstate يُستهلك", async () => {
  const restore = stubGoogle();
  try {
    const env = ENV();
    const reg = await call(env, "/api/register", { method:"POST", body:{ name:"ضحية" } });
    // مهاجم يبدأ التدفق ويحاول زرع عودته في متصفح بلا كوكي الربط
    const f = await startFlow(env, "/api/auth/google/link-start", reg.data.token);
    const noCookie = await call(env, "/auth/google/callback?code=abc&state="+f.state);
    assert.match(noCookie.headers.get("location"), /reason=browser/);
    assert.equal(cookiePair(noCookie.headers, "dondaro_session"), null);
    // إعادة تشغيل نفس state حتى بالكوكي الصحيح مرفوضة (استعمال واحد)
    const replay = await call(env, "/auth/google/callback?code=abc&state="+f.state,
      { cookie: f.oauthCookie });
    assert.match(replay.headers.get("location"), /reason=state/);
    // كوكي غلط من متصفح آخر
    const wrong = await startAndCallback(env, "/api/auth/google/link-start", reg.data.token,
      { cookie: "dondaro_oauth=" + "0".repeat(48) });
    assert.match(wrong.headers.get("location"), /reason=browser/);
    const st = await call(env, "/api/state", { token: reg.data.token });
    assert.equal(st.data.google_linked, false);
  } finally { restore(); }
});

test("تهيئة مخطط المصادقة: تزامن وقواعد منفصلة ومخطط قديم", async () => {
  const restore = stubGoogle();
  try {
    const env = ENV();
    // مخطط قديم قبل أعمدة browser/nonce
    env.DB.db.exec("CREATE TABLE oauth_states (state_hash TEXT PRIMARY KEY, mode TEXT," +
      " player_token TEXT, created INTEGER, expires INTEGER)");
    const starts = await Promise.all(Array.from({ length: 10 }, () =>
      call(env, "/api/auth/google/login-start", { method:"POST", body:{} })));
    assert.ok(starts.every((r) => r.status === 200));
    const cols = env.DB.db.prepare("PRAGMA table_info(oauth_states)").all().map((c) => c.name);
    assert.ok(cols.includes("browser_hash") && cols.includes("nonce_hash"));
    const pcols = env.DB.db.prepare("PRAGMA table_info(players)").all().map((c) => c.name);
    assert.ok(pcols.includes("google_sub") && pcols.includes("google_email"));
    const idx = env.DB.db.prepare("PRAGMA index_list(players)").all()
      .find((r) => r.name === "idx_players_google_sub");
    assert.ok(idx && Number(idx.unique) === 1);
    // قاعدة منفصلة لا تتأثر بعلامة جاهزية القاعدة الأولى
    const env2 = ENV();
    const r2 = await call(env2, "/api/auth/google/login-start", { method:"POST", body:{} });
    assert.equal(r2.status, 200);
    const cols2 = env2.DB.db.prepare("PRAGMA table_info(players)").all().map((c) => c.name);
    assert.ok(cols2.includes("google_sub"));
  } finally { restore(); }
});

test("تحقق OpenID Connect: انتهاء/جمهور/مُصدِر/بريد/nonce/إصدار وفشل تبادل", async () => {
  const now = Math.floor(Date.now()/1000);
  const cases = [
    [{ claims:{ exp: now-10 } }, /reason=verify/],
    [{ claims:{ aud: "other-client" } }, /reason=verify/],
    [{ claims:{ iss: "https://evil.example" } }, /reason=verify/],
    [{ claims:{ email_verified: "false" } }, /reason=verify/],
    [{ claims:{ nonce: "wrong-nonce" } }, /reason=verify/],
    [{ claims:{ iat: now+3600 } }, /reason=verify/],
    [{ claims:{ azp: "other-client" } }, /reason=verify/],
    [{ exchangeStatus: 400 }, /reason=exchange/],
    [{ tokenResponse: { token_type: "Bearer" } }, /reason=exchange/],
    [{ verifyStatus: 400 }, /reason=verify/],
  ];
  for (const [opts, pattern] of cases) {
    const restore = stubGoogle("sub-123", "boss@gmail.com", opts);
    try {
      const env = ENV();
      const reg = await call(env, "/api/register", { method:"POST", body:{ name:"فحص" } });
      const cb = await startAndCallback(env, "/api/auth/google/link-start", reg.data.token);
      assert.match(cb.headers.get("location"), pattern, JSON.stringify(opts));
      assert.equal(cookiePair(cb.headers, "dondaro_session"), null);
      const st = await call(env, "/api/state", { token: reg.data.token });
      assert.equal(st.data.google_linked, false);
    } finally { restore(); }
  }
});

test("تغيير هوية Google: إعادة ربط مختلفة مرفوضة والدخول بها غير مربوط", async () => {
  let restore = stubGoogle("sub-123", "boss@gmail.com");
  const env = ENV();
  const reg = await call(env, "/api/register", { method:"POST", body:{ name:"زعيم" } });
  const cb = await startAndCallback(env, "/api/auth/google/link-start", reg.data.token);
  assert.match(cb.headers.get("location"), /google=linked/);
  restore();
  restore = stubGoogle("sub-999", "other@gmail.com");
  try {
    const relink = await startAndCallback(env, "/api/auth/google/link-start", reg.data.token);
    assert.match(relink.headers.get("location"), /confirm-relink/);
    const login = await startAndCallback(env, "/api/auth/google/login-start");
    assert.match(login.headers.get("location"), /not-linked/);
    const st = await call(env, "/api/state", { token: reg.data.token });
    assert.equal(st.data.google_email, "boss@gmail.com");
  } finally { restore(); }
});

test("تسجيل الخروج يُبطل كل الجلسات والرمز القديم، والعودة بـGoogle تحفظ التقدم", async () => {
  const restore = stubGoogle();
  try {
    const env = ENV();
    const reg = await call(env, "/api/register", { method:"POST", body:{ name:"خارج" } });
    await startAndCallback(env, "/api/auth/google/link-start", reg.data.token);
    const login1 = await startAndCallback(env, "/api/auth/google/login-start");
    const sess1 = cookiePair(login1.headers, "dondaro_session");
    const login2 = await startAndCallback(env, "/api/auth/google/login-start");
    const sess2 = cookiePair(login2.headers, "dondaro_session");
    assert.equal((await call(env, "/api/state", { cookie: sess1 })).status, 200);
    assert.equal((await call(env, "/api/state", { token: reg.data.token })).status, 200);
    const out = await call(env, "/api/auth/logout",
      { method:"POST", body:{}, token: reg.data.token, cookie: sess1 });
    assert.equal(out.status, 200);
    assert.match(setCookies(out.headers).join(" "), /dondaro_session=;.*Max-Age=0/);
    // لا جلسة ولا رمز قديم يعمل بعد الخروج
    assert.equal((await call(env, "/api/state", { cookie: sess1 })).status, 401);
    assert.equal((await call(env, "/api/state", { cookie: sess2 })).status, 401);
    assert.equal((await call(env, "/api/state", { token: reg.data.token })).status, 401);
    assert.equal(env.DB.db.prepare("SELECT COUNT(*) n FROM sessions").get().n, 0);
    // العودة بـGoogle لنفس التقدم
    const back = await startAndCallback(env, "/api/auth/google/login-start");
    assert.match(back.headers.get("location"), /google=login/);
    const sess3 = cookiePair(back.headers, "dondaro_session");
    const st = await call(env, "/api/state", { cookie: sess3 });
    assert.equal(st.status, 200); assert.equal(st.data.name, "خارج");
    assert.equal(st.data.money, 10000); assert.equal(st.data.google_linked, true);
  } finally { restore(); }
});
