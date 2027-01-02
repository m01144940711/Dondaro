import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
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

function introScript() {
  const start = ui.indexOf("/* واجهة الافتتاح المعتمدة");
  const end = ui.indexOf("\nbuildActors();", start);
  assert.ok(start >= 0 && end > start, "intro script block exists");
  return ui.slice(start, end);
}

class FakeClassList {
  constructor(owner) { this.owner = owner; }
  add(...names) { names.forEach((n) => this.owner.classes.add(n)); }
  remove(...names) { names.forEach((n) => this.owner.classes.delete(n)); }
  toggle(name, force) {
    if (force === undefined) force = !this.owner.classes.has(name);
    if (force) this.owner.classes.add(name); else this.owner.classes.delete(name);
    return force;
  }
  contains(name) { return this.owner.classes.has(name); }
}

class FakeElement {
  constructor(id) {
    this.id = id;
    this.classes = new Set(id === "introOverlay" ? ["loading"] : []);
    this.classList = new FakeClassList(this);
    this.style = {};
    this.attrs = {};
    this.listeners = {};
    this.textContent = "";
    this.disabled = id === "introStart" || id === "introContinue";
    this.parentNode = { removeChild() {} };
    this.buffered = { length: 0, end: () => 0 };
    this.duration = 7.5;
    this.currentTime = 0;
    this.muted = true;
    this.volume = 1;
    this.loadCalls = 0;
    this.playCalls = 0;
    this.playResult = Promise.resolve();
  }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name) { (this.listeners[name] || []).slice().forEach((fn) => fn()); }
  load() { this.loadCalls++; }
  play() { this.playCalls++; return this.playResult; }
  pause() {}
}

function makeRuntime() {
  const elements = {};
  for (const id of ["introOverlay", "introVideo", "introBar", "introBarWrap", "introPct",
    "introError", "introSound", "introStart", "introContinue", "introSkip", "introRetry"])
    elements[id] = new FakeElement(id);
  const timers = [];
  const images = [];
  const audios = [];
  class FakeImage {
    constructor() { this.onload = null; this.onerror = null; this._src = ""; images.push(this); }
    set src(v) { this._src = v; }
    get src() { return this._src; }
  }
  class FakeAudio {
    constructor(src) {
      this.src = src; this.listeners = {}; this.preload = "";
      this.volume = 1; this.loadCalls = 0; audios.push(this);
    }
    addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
    emit(name) { (this.listeners[name] || []).forEach((fn) => fn()); }
    load() { this.loadCalls++; }
    pause() {}
  }
  const sandbox = {
    console: { warn() {} },
    el: (id) => elements[id] || null,
    tok: "token",
    musicWanted: true,
    bgMusic: null,
    musicOn: false,
    disarmMusicStart() {},
    setMusicLabel() {},
    ensureBgMusic: () => ({ volume: 1 }),
    startMusic() {},
    openPanel() {},
    localStorage: {
      data: {},
      getItem(k) { return this.data[k] ?? null; },
      setItem(k, v) { this.data[k] = v; },
    },
    navigator: { onLine: true, hardwareConcurrency: 8 },
    Image: FakeImage,
    Audio: FakeAudio,
    setTimeout(fn, ms) { timers.push({ fn, ms, cleared: false }); return timers.length; },
    clearTimeout(id) { if (timers[id - 1]) timers[id - 1].cleared = true; },
    setInterval(fn, ms) { timers.push({ fn, ms, cleared: false, interval: true }); return timers.length; },
    clearInterval(id) { if (timers[id - 1]) timers[id - 1].cleared = true; },
  };
  sandbox.window = {
    console: sandbox.console,
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
  };
  sandbox.document = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(introScript(), sandbox);
  return { sandbox, elements, timers, images, audios };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("intro: black start, no first icon, approved video, press to start", () => {
  assert.match(ui, /id="introOverlay"[^>]*class="loading"/);
  assert.match(ui, /#introOverlay\{[^}]*background:#020204/);
  assert.match(ui, /<video id="introVideo" src="\/video\/intro-calm\.mp4\?v=338"[^>]*playsinline/);
  assert.equal((ui.match(/id="introStart"/g) || []).length, 1);
  assert.match(ui, /id="introStart"[^>]*disabled[^>]*>اضغط للبدء</);
  assert.doesNotMatch(ui, /introCrown|أيقونة التاج/);
});

test("intro: real loading percent, menu buttons, error+retry, safe area", () => {
  assert.match(ui, /جارٍ تجهيز عالم DONDARO/);
  assert.match(ui, /id="introPct"/);
  assert.match(ui, /role="progressbar"/);
  assert.match(ui, /introWeights=\{video:50,map:30,icon:10,audio:10\}/);
  assert.match(ui, /#introOverlay\.error #introMenu\{opacity:1;pointer-events:auto\}/);
  for (const label of ["استكمال", "إعدادات", "الصوت", "إعادة المحاولة", "تخطي"])
    assert.ok(ui.includes(label), label);
  assert.match(ui, /safe-area-inset-bottom/);
  assert.match(ui, /prefers-reduced-motion/);
  assert.match(ui, /min-aspect-ratio:3\/4/);
});

test("intro runtime: scene is exactly 7500ms and ready only after all assets succeed", async () => {
  const { sandbox, elements, timers, images, audios } = makeRuntime();
  sandbox.startIntro();
  await tick();
  const sceneTimer = timers.find((t) => t.ms === 7500);
  assert.ok(sceneTimer, "7500ms scene timer exists");
  assert.equal(timers.some((t) => t.ms === 5800), false, "old 5800ms timing removed");
  assert.equal(sandbox.INTRO_SCENE_MS, 7500);
  assert.equal(elements.introStart.disabled, true);

  elements.introVideo.emit("canplaythrough");
  images.forEach((im) => im.onload());
  audios[0].emit("loadedmetadata");
  assert.equal(sandbox.introPctShown, 100);
  assert.equal(sandbox.introCoreReady, true);
  assert.equal(elements.introOverlay.classList.contains("ready"), false, "not ready before scene ends");
  assert.equal(elements.introStart.disabled, true);

  sceneTimer.fn();
  assert.equal(elements.introOverlay.classList.contains("ready"), true);
  assert.equal(elements.introStart.disabled, false);
  assert.equal(elements.introContinue.disabled, false);
});

test("intro runtime: failed resources do not count as loaded and retry can recover", async () => {
  const { sandbox, elements, timers, images, audios } = makeRuntime();
  sandbox.startIntro();
  await tick();

  // Video buffered halfway = 25 of its 50 weight; everything else fails.
  elements.introVideo.buffered = { length: 1, end: () => 3.75 };
  elements.introVideo.emit("progress");
  assert.equal(sandbox.introPctShown, 25);
  images.forEach((im) => im.onerror());
  audios[0].emit("error");
  assert.equal(sandbox.introPctShown, 25, "map/icon/audio failures add no percent");
  assert.deepEqual(Object.keys(sandbox.introFailed).sort(), ["audio", "icon", "map"]);
  assert.equal(sandbox.introCoreReady, false);
  assert.equal(elements.introOverlay.classList.contains("error"), true);
  assert.match(elements.introError.textContent, /تعذّر/);

  timers.find((t) => t.ms === 7500).fn();
  assert.equal(elements.introOverlay.classList.contains("ready"), false);
  assert.equal(elements.introStart.disabled, true);

  sandbox.introRetry();
  assert.equal(images.length, 4, "map and icon retried");
  assert.equal(audios.length, 2, "audio retried");
  images.slice(2).forEach((im) => im.onload());
  audios[1].emit("loadedmetadata");
  assert.equal(sandbox.introPctShown, 75, "video still only half buffered");
  elements.introVideo.emit("canplaythrough");
  assert.equal(sandbox.introPctShown, 100);
  assert.equal(elements.introOverlay.classList.contains("error"), false);
  assert.equal(elements.introOverlay.classList.contains("ready"), true);
  assert.equal(elements.introStart.disabled, false);
});

test("intro runtime: video play failure is an error, not 50 percent success", async () => {
  const { sandbox, elements, images, audios } = makeRuntime();
  elements.introVideo.playResult = Promise.reject(new Error("blocked"));
  sandbox.startIntro();
  await tick(); await tick();
  images.forEach((im) => im.onload());
  audios[0].emit("loadedmetadata");
  assert.equal(sandbox.introAssets.video, 0);
  assert.ok(sandbox.introFailed.video);
  assert.equal(sandbox.introPctShown, 50, "only map+icon+audio counted");
  assert.equal(elements.introOverlay.classList.contains("fallback"), true);
  assert.equal(elements.introOverlay.classList.contains("error"), true);
  assert.equal(elements.introStart.disabled, true);
});

test("intro: music starts at game start, mute persisted, double-press guard", () => {
  assert.match(ui, /function finishIntro\(\)\{\s*if\(introFinished\)return/);
  assert.match(ui, /localStorage\.setItem\('dondaro_music_wanted'/);
  assert.match(ui, /startIntro\(\);\nvar googleResult=/); /* إقلاع بجلسة Google أو توكن محلي */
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

test("worker: guard car and bike rider images serve exact webp bytes from KV", async () => {
  const e = env();
  for (const [path, key, seed] of [
    ["/img/guard-car.webp?v=338", "img:guard-car", 7],
    ["/img/bike-rider.webp?v=338", "img:bike-rider", 11],
  ]) {
    const bytes = Buffer.from([0x52,0x49,0x46,0x46,seed,0,0,0,0x57,0x45,0x42,0x50,seed]);
    await e.DONDARO_KV.put(key, new Uint8Array(bytes));
    const res = await worker.fetch(new Request("http://localhost" + path), e);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("Content-Type"), "image/webp", path);
    assert.equal(Number(res.headers.get("Content-Length")), bytes.length, path);
    const got = Buffer.from(await res.arrayBuffer());
    assert.equal(createHash("sha256").update(got).digest("hex"),
      createHash("sha256").update(bytes).digest("hex"), path);
  }
});

test("parallel work preserved: human scale, vehicles, roads, music, intro together", () => {
  assert.match(ui, /const HUMAN_SCALE = Object\.freeze/);
  assert.match(ui, /function getHumanDimensions\(displayedMapWidth, variant\)/);
  assert.match(ui, /mafia-boss\.glb/);
  assert.match(ui, /citizen-male\.glb/);
  assert.match(ui, /guard-car\.webp\?v=338/);
  assert.match(ui, /bike-rider\.webp\?v=338/);
  assert.match(ui, /silent-square\.mp3\?v=337/);
  assert.match(ui, /id="introOverlay"/);
  assert.doesNotMatch(ui, /personH=Math\.min\(mapWorldH\*CITY_H\*mapScale\*0\.0085,28\)/);
  assert.match(ui, /var STREET_X = \[8\.4, 32\.1, 66\.5, 94\.8\]/);
  assert.doesNotMatch(ui, /var STREET_X = \[[^\]]*47\.4/);
  assert.match(ui, /vehicleSprite[\s\S]*object-fit:contain/);
  assert.doesNotMatch(ui, /vehicleSprite[\s\S]{0,300}object-fit:fill/);
});

test("worker: health reports intro version, homepage contains intro", async () => {
  const e = env();
  const health = await (await worker.fetch(new Request("http://localhost/api/health"), e)).json();
  assert.equal(health.version, "cloudflare-v3.38-calm-intro-integration");
  const home = await (await worker.fetch(new Request("http://localhost/"), e)).text();
  assert.ok(home.includes('id="introOverlay"'));
  assert.ok(home.includes("اضغط للبدء"));
});

test("intro loading fix: immediate poster/status and independent asset timeouts", async () => {
  assert.match(ui, /id="introPoster"[\s\S]*\/img\/icon\.webp\?v=28/);
  assert.match(ui, /id="introStatus"[^>]*>بنجهّز المشهد والخريطة والموسيقى…/);
  assert.match(ui, /introAssetTimeoutMs=\{video:15000,map:8000,icon:8000,audio:8000\}/);
  const { sandbox, elements, timers, images, audios } = makeRuntime();
  sandbox.startIntro();
  await tick();
  // Delayed video alone: other assets complete, progress is exactly 50%.
  images.forEach((im) => im.onload());
  audios[0].emit("loadedmetadata");
  assert.equal(sandbox.introPctShown, 50);
  assert.equal(elements.introStart.disabled, true);
  // Video timeout fails only video; it is not counted as success.
  timers.find((t) => t.ms === 15000).fn();
  assert.ok(sandbox.introFailed.video);
  assert.equal(sandbox.introPctShown, 50);
  assert.equal(elements.introOverlay.classList.contains("error"), true);
});

test("intro loading fix: map failure is 70%, retry success clears old error", async () => {
  const { sandbox, elements, images, audios } = makeRuntime();
  sandbox.startIntro();
  await tick();
  elements.introVideo.emit("canplaythrough");
  images[0].onerror(); // map
  images[1].onload(); // icon
  audios[0].emit("loadedmetadata");
  assert.equal(sandbox.introPctShown, 70);
  assert.match(elements.introError.textContent, /تعذّر تحميل الخريطة/);
  sandbox.introRetry();
  assert.equal(elements.introError.textContent, "");
  images[2].onload();
  assert.equal(sandbox.introPctShown, 100);
  assert.equal(elements.introError.textContent, "");
  assert.equal(elements.introOverlay.classList.contains("error"), false);
});
