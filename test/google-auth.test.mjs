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
function stubGoogle(sub="sub-123", email="boss@gmail.com") {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.startsWith("https://oauth2.googleapis.com/tokeninfo"))
      return Response.json({ aud:"test-client", iss:"https://accounts.google.com", sub, email,
        email_verified:"true", exp: Math.floor(Date.now()/1000)+3600 });
    if (u.startsWith("https://oauth2.googleapis.com/token"))
      return Response.json({ id_token:"fake-id-token" });
    return orig(url);
  };
  return () => { globalThis.fetch = orig; };
}
async function startAndCallback(env, startPath, token) {
  const start = await call(env, startPath, { method:"POST", body:{}, token });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  const state = new URL(start.data.url).searchParams.get("state");
  assert.ok(state && new URL(start.data.url).searchParams.get("redirect_uri") ===
    "https://preview.test/auth/google/callback");
  return call(env, "/auth/google/callback?code=abc&state="+state);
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
    const cookie = cb.headers.get("set-cookie"); assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/);
    const st = await call(env, "/api/state", { token: reg.data.token });
    assert.equal(st.data.google_linked, true); assert.equal(st.data.google_email, "boss@gmail.com");
    assert.equal(st.data.money, 10000); // التقدم محفوظ
    // دخول من جهاز تاني: جلسة كوكي بلا توكن محلي
    const login = await startAndCallback(env, "/api/auth/google/login-start");
    assert.match(login.headers.get("location"), /google=login/);
    const sess = login.headers.get("set-cookie").split(";")[0];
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
