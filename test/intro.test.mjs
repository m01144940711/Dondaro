import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";

const ui = readFileSync(new URL("../src/ui.html", import.meta.url), "utf8");

class FakeKV {
  constructor() { this.map = new Map(); }
  async get(key, options) {
    if (!this.map.has(key)) return null;
    const v = this.map.get(key);
    if (options && options.type === "arrayBuffer") {
      if (v instanceof Uint8Array) return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
      return v;
    }
    return v;
  }
  async put(key, value) { this.map.set(key, value); }
}
const env = () => ({ DONDARO_KV: new FakeKV(), DB: null });

test("intro: black start, no first icon, approved video, press to start", () => {
  assert.match(ui, /id="introOverlay"[^>]*class="loading"/);
  assert.match(ui, /#introOverlay\{[^}]*background:#020204/);
  assert.match(ui, /<video id="introVideo" src="\/video\/intro-calm\.mp4\?v=338"[^>]*playsinline/);
  assert.equal((ui.match(/id="introStart"/g) || []).length, 1);
  assert.match(ui, /id="introStart"[^>]*>اضغط للبدء</);
  assert.doesNotMatch(ui, /introCrown|أيقونة التاج/);
});

test("intro: real loading percent, menu buttons, error+retry, safe area", () => {
  assert.match(ui, /جارٍ تجهيز عالم DONDARO/);
  assert.match(ui, /id="introPct"/);
  assert.match(ui, /role="progressbar"/);
  assert.match(ui, /introWeights=\{video:50,map:30,icon:10,audio:10\}/);
  for (const label of ["استكمال", "إعدادات", "الصوت", "إعادة المحاولة", "تخطي"])
    assert.ok(ui.includes(label), label);
  assert.match(ui, /safe-area-inset-bottom/);
  assert.match(ui, /prefers-reduced-motion/);
  assert.match(ui, /min-aspect-ratio:3\/4/);
});

test("intro: music starts at game start, mute persisted, double-press guard", () => {
  assert.match(ui, /function finishIntro\(\)\{\s*if\(introFinished\)return/);
  assert.match(ui, /localStorage\.setItem\('dondaro_music_wanted'/);
  assert.match(ui, /startIntro\(\);\nif\(tok\)/);
  assert.match(ui, /silent-square\.mp3\?v=337/);
  assert.match(ui, /visibilitychange/);
});

test("worker: intro video route serves mp4 with Range, 404 when missing", async () => {
  const e = env();
  const missing = await worker.fetch(new Request("http://localhost/video/intro-calm.mp4"), e);
  assert.equal(missing.status, 404);
  await e.DONDARO_KV.put("video:intro-calm", new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
  const full = await worker.fetch(new Request("http://localhost/video/intro-calm.mp4?v=338"), e);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("Content-Type"), "video/mp4");
  assert.equal(full.headers.get("Accept-Ranges"), "bytes");
  const part = await worker.fetch(new Request("http://localhost/video/intro-calm.mp4", {
    headers: { Range: "bytes=2-5" },
  }), e);
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("Content-Range"), "bytes 2-5/10");
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [2, 3, 4, 5]);
  const bad = await worker.fetch(new Request("http://localhost/video/intro-calm.mp4", {
    headers: { Range: "bytes=50-60" },
  }), e);
  assert.equal(bad.status, 416);
});

test("worker: health reports intro version, homepage contains intro", async () => {
  const e = env();
  const health = await (await worker.fetch(new Request("http://localhost/api/health"), e)).json();
  assert.equal(health.version, "cloudflare-v3.38-calm-intro");
  const home = await (await worker.fetch(new Request("http://localhost/"), e)).text();
  assert.ok(home.includes('id="introOverlay"'));
  assert.ok(home.includes("اضغط للبدء"));
});
