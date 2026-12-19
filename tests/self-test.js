/* SULU - Node tabanlı güvenlik / kararlılık testleri (tarayıcı gerektirmez) */
"use strict";

const assert = require("assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const SHARED_SRC = fs.readFileSync(path.join(ROOT, "shared.js"), "utf8");
const BACKGROUND_SRC = fs.readFileSync(path.join(ROOT, "background.js"), "utf8");
const OFFSCREEN_SRC = fs.readFileSync(path.join(ROOT, "offscreen.js"), "utf8");

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log("  ok - " + name);
  } catch (err) {
    failures.push({ name, err });
    console.error("  FAIL - " + name + "\n    " + (err && err.stack ? err.stack.split("\n").slice(0, 4).join("\n    ") : err));
  }
}

/* ---------- shared.js ---------- */
function loadShared() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC, ctx, { filename: "shared.js" });
  return {
    ctx,
    invoke: (fn, ...args) => {
      ctx.__args = args;
      return vm.runInContext(`${fn}(...__args)`, ctx);
    },
    run: (code) => vm.runInContext(code, ctx)
  };
}

function makeResponse(status, body, headers = {}) {
  const lower = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (Object.prototype.hasOwnProperty.call(lower, String(name).toLowerCase()) ? lower[String(name).toLowerCase()] : null) },
    text: async () => (typeof body === "string" ? body : JSON.stringify(body))
  };
}

function translationBody(text, detected = "en") {
  return [[[text, "source", null, null, 10]], null, detected];
}

/* ---------- background.js ---------- */
function loadBackground(options = {}) {
  let now = options.startTime || 1_700_000_000_000;
  const RealDate = Date;
  function FakeDate(...args) {
    return new RealDate(...args);
  }
  FakeDate.now = () => now;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;

  const store = { ...(options.initialStore || {}) };
  const listeners = {};
  const sent = [];
  const executed = [];
  const sleepCalls = [];
  const harness = {
    store,
    listeners,
    sent,
    executed,
    sleepCalls,
    fetchCalls: [],
    runtimeSendMessageImpl: options.runtimeSendMessage || null,
    executeImpl: options.executeScript || null,
    activeTab: options.activeTab === undefined ? { id: 7 } : options.activeTab,
    advance(ms) {
      now += ms;
    }
  };

  function pickStored(keys) {
    const out = {};
    if (Array.isArray(keys)) {
      for (const k of keys) if (Object.prototype.hasOwnProperty.call(store, k)) out[k] = store[k];
    } else if (typeof keys === "string") {
      if (Object.prototype.hasOwnProperty.call(store, keys)) out[keys] = store[keys];
    } else if (keys && typeof keys === "object") {
      Object.assign(out, keys);
      for (const k of Object.keys(keys)) if (Object.prototype.hasOwnProperty.call(store, k)) out[k] = store[k];
    }
    return JSON.parse(JSON.stringify(out));
  }

  let uuidSeq = 0;
  const chrome = {
    runtime: {
      id: "ext-id",
      onInstalled: { addListener: (fn) => { listeners.installed = fn; } },
      onStartup: { addListener: (fn) => { listeners.startup = fn; } },
      onMessage: { addListener: (fn) => { listeners.message = fn; } },
      sendMessage: (message) => {
        sent.push(message);
        if (harness.runtimeSendMessageImpl) {
          return Promise.resolve().then(() => harness.runtimeSendMessageImpl(message));
        }
        return Promise.resolve({ ok: true });
      }
    },
    storage: {
      local: {
        get: async (keys) => pickStored(keys),
        set: async (obj) => { Object.assign(store, JSON.parse(JSON.stringify(obj))); }
      },
      sync: {
        get: async () => ({}),
        remove: async () => {}
      }
    },
    contextMenus: {
      removeAll: async () => {},
      create: () => {},
      onClicked: { addListener: (fn) => { listeners.menu = fn; } }
    },
    commands: { onCommand: { addListener: (fn) => { listeners.command = fn; } } },
    tabs: { query: async () => (harness.activeTab ? [harness.activeTab] : []) },
    scripting: {
      executeScript: async (arg) => {
        executed.push(arg);
        if (harness.executeImpl) return harness.executeImpl(arg);
        return [{ result: "" }];
      }
    },
    action: {
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {}
    }
  };
  if (options.offscreen !== false) {
    chrome.offscreen = {
      hasDocument: async () => Boolean(options.hasDocument),
      createDocument: async () => {
        harness.offscreenCreated = (harness.offscreenCreated || 0) + 1;
      },
      closeDocument: async () => {}
    };
  }

  const ctx = {
    console: options.console || { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    AbortController,
    chrome,
    crypto: { randomUUID: () => `uuid-${++uuidSeq}` },
    fetch: async (url, init) => {
      harness.fetchCalls.push({ url: String(url), init });
      if (!options.fetchImpl) throw new Error("fetch mock yok");
      return options.fetchImpl(String(url), init, harness);
    },
    Date: FakeDate,
    __sleepCalls: sleepCalls,
    __advance: (ms) => { now += ms; },
    importScripts: (file) => {
      if (file === "shared.js") vm.runInContext(SHARED_SRC, ctx, { filename: "shared.js" });
    }
  };
  vm.createContext(ctx);
  vm.runInContext(BACKGROUND_SRC, ctx, { filename: "background.js" });
  vm.runInContext("sleep = async (ms) => { __sleepCalls.push(ms); __advance(ms); };", ctx);

  harness.ctx = ctx;
  harness.invoke = (fn, ...args) => {
    ctx.__args = args;
    return vm.runInContext(`${fn}(...__args)`, ctx);
  };
  harness.run = (code) => vm.runInContext(code, ctx);
  harness.dispatch = (message, sender) => {
    let respond;
    const response = new Promise((resolve) => { respond = resolve; });
    const ret = listeners.message(message, sender || { id: "ext-id", url: "chrome-extension://ext-id/popup.html" }, respond);
    return { ret, response };
  };
  return harness;
}

async function waitFor(predicate, timeoutMs = 1500) {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error("waitFor zaman aşımı");
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/* ---------- offscreen.js ---------- */
function loadOffscreen(options = {}) {
  let listener = null;
  const sent = [];
  const utterances = [];
  let cancelCount = 0;
  const defaultVoices = [
    { name: "TR Uzak", voiceURI: "tr-remote", lang: "tr-TR", localService: false },
    { name: "TR Yerel", voiceURI: "tr-local", lang: "tr-TR", localService: true }
  ];
  const harness = {
    sent,
    utterances,
    get cancelCount() { return cancelCount; },
    throwSpeak: null,
    voices: options.voices || defaultVoices
  };
  const synth = {
    getVoices: () => harness.voices,
    speak: (utterance) => {
      utterances.push(utterance);
      if (harness.throwSpeak && harness.throwSpeak(utterance)) throw new Error("speak failed");
    },
    cancel: () => { cancelCount += 1; },
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = "";
      this.voice = null;
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
      this.onend = null;
      this.onerror = null;
    }
  }
  const ctx = {
    console: options.console || { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    window: { speechSynthesis: synth },
    SpeechSynthesisUtterance: FakeUtterance,
    chrome: {
      runtime: {
        sendMessage: (message) => { sent.push(message); return Promise.resolve({ ok: true }); },
        onMessage: { addListener: (fn) => { listener = fn; } }
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC, ctx, { filename: "shared.js" });
  vm.runInContext(OFFSCREEN_SRC, ctx, { filename: "offscreen.js" });
  harness.run = (code) => vm.runInContext(code, ctx);
  harness.dispatch = (message) => new Promise((resolve) => {
    let done = false;
    const respond = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    listener(message, {}, respond);
  });
  return harness;
}

/* ================= TESTLER ================= */
(async () => {
  console.log("shared.js");

  await test("ayarlar: tür, dil, aralık ve ses alanları temizlenir", () => {
    const s = loadShared();
    const out = s.invoke("sanitizeSettings", {
      enabled: "false",
      targetLang: "XX",
      sourceLang: "EN",
      rate: 99,
      pitch: -5,
      volume: "0.25",
      voiceURI: "k\u0000ot\u00fc ses " + "x".repeat(300),
      voiceLang: "tr_TR",
      extra: "yok sayılır"
    });
    assert.equal(out.enabled, true);
    assert.equal(out.targetLang, "tr");
    assert.equal(out.sourceLang, "en");
    assert.equal(out.rate, 2);
    assert.equal(out.pitch, 0);
    assert.equal(out.volume, 0.25);
    assert.equal(out.voiceURI.length, 256);
    assert.ok(!out.voiceURI.includes("\u0000"));
    assert.equal(out.voiceLang, "tr-TR");
    assert.ok(!Object.prototype.hasOwnProperty.call(out, "extra"));
  });

  await test("ayarlar: mergeSettings bilinmeyen alanları eklemez, mergeSpeechSettings enabled değiştirmez", () => {
    const s = loadShared();
    const base = { enabled: true, targetLang: "tr", rate: 1, volume: 1 };
    const merged = s.invoke("mergeSettings", base, { rate: 1.25, __proto__: { polluted: true }, extra: 1 });
    assert.equal(merged.rate, 1.25);
    assert.ok(!Object.prototype.hasOwnProperty.call(merged, "extra"));
    assert.equal({}.polluted, undefined);
    const speech = s.invoke("mergeSpeechSettings", base, { enabled: false, targetLang: "de", rate: 0.1, voiceLang: "de_DE" });
    assert.equal(speech.enabled, true);
    assert.equal(speech.targetLang, "de");
    assert.equal(speech.rate, 0.5);
    assert.equal(speech.voiceLang, "de-DE");
  });

  await test("metin: cleanSpeechText kontrol karakterlerini temizler ve sınırlar", () => {
    const s = loadShared();
    const out = s.invoke("cleanSpeechText", "  Merhaba\u0000\u0007   dünya\n\n  ", 11);
    assert.equal(out, "Merhaba dün");
    assert.equal(s.invoke("cleanSpeechText", 12345), "");
  });

  await test("seslendirme: splitSpeechChunks cümle sınırına yakın böler ve vekil çifti bozmaz", () => {
    const s = loadShared();
    assert.equal(Array.from(s.invoke("splitSpeechChunks", "   ")).length, 0);
    const sentence = "Bu ilk cümledir ve biraz uzundur. İkinci cümle de burada yer alıyor!";
    const parts = s.invoke("splitSpeechChunks", sentence, 45);
    assert.ok(parts.length >= 2);
    assert.equal(parts.join(" "), sentence);
    for (const part of parts) assert.ok(part.length <= 53);

    const emoji = "😀".repeat(120);
    const emojiParts = s.invoke("splitSpeechChunks", emoji, 41);
    assert.ok(emojiParts.length > 1);
    assert.equal(emojiParts.join(""), emoji);
    const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
    for (const part of emojiParts) assert.ok(!lone.test(part));

    const long = s.invoke("splitSpeechChunks", "kelime ".repeat(400).trim());
    assert.ok(long.length > 1);
    for (const part of long) assert.ok(part.length <= 180);
  });

  await test("ses: pickBestVoice öncelik sırası doğru", () => {
    const s = loadShared();
    const voices = [
      { name: "EN", voiceURI: "en1", lang: "en-US", localService: true },
      { name: "TR uzak", voiceURI: "tr1", lang: "tr-TR", localService: false },
      { name: "TR yerel", voiceURI: "tr2", lang: "tr-TR", localService: true },
      { name: "DE", voiceURI: "de1", lang: "de-DE", localService: true }
    ];
    assert.equal(s.invoke("pickBestVoice", voices, { targetLang: "tr", voiceURI: "de1" }).name, "DE");
    assert.equal(s.invoke("pickBestVoice", voices, { targetLang: "tr" }).name, "TR yerel");
    assert.equal(s.invoke("pickBestVoice", voices, { targetLang: "fr" }), null);
    assert.equal(s.invoke("pickBestVoice", null, {}), null);
  });

  console.log("background.js - ayarlar, mesajlar, çeviri");

  await test("arka plan: varsayılan ayarlar ve SAVE_SETTINGS doğrulaması", async () => {
    const h = loadBackground({ startTime: 1000 });
    const r1 = await h.dispatch({ type: "GET_SETTINGS" }).response;
    assert.equal(r1.ok, true);
    assert.equal(r1.settings.targetLang, "tr");
    assert.equal(r1.settings.enabled, true);

    const r2 = await h.dispatch({ type: "SAVE_SETTINGS", settings: { rate: 9, sourceLang: "bad", voiceURI: "a".repeat(400) } }).response;
    assert.equal(r2.ok, true);
    assert.equal(r2.settings.rate, 2);
    assert.equal(r2.settings.sourceLang, "auto");
    assert.equal(r2.settings.voiceURI.length, 256);
    assert.equal(h.store.rate, 2);

    const r3 = await h.dispatch({ type: "SAVE_SETTINGS", settings: ["geçersiz"] }).response;
    assert.equal(r3.ok, false);
  });

  await test("arka plan: yabancı gönderen ve farklı hedef reddedilir", () => {
    const h = loadBackground();
    const badSender = h.dispatch({ type: "GET_SETTINGS" }, { id: "baska-eklenti" });
    assert.equal(badSender.ret, false);
    const badTarget = h.dispatch({ target: "offscreen", type: "SPEAK", chunks: ["x"] });
    assert.equal(badTarget.ret, false);
    const unknown = h.dispatch({ type: "BILINMEYEN" });
    assert.equal(unknown.ret, true);
    return unknown.response.then((res) => {
      assert.equal(res.ok, false);
      assert.match(res.error, /Bilinmeyen/);
    });
  });

  await test("çeviri: başarılı istek, önbellek ve eşzamanlı tekilleştirme", async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    let calls = 0;
    const h = loadBackground({
      fetchImpl: async (url) => {
        calls += 1;
        await gate;
        assert.match(url, /translate\.googleapis\.com/);
        assert.ok(url.includes("q=Merhaba%20d%C3%BCnya"));
        return makeResponse(200, translationBody("Hello world"));
      }
    });
    const p1 = h.invoke("translateText", "Merhaba dünya", "auto", "en");
    const p2 = h.invoke("translateText", "Merhaba dünya", "auto", "en");
    release();
    const [a, b] = await Promise.all([p1, p2]);
    assert.equal(a, "Hello world");
    assert.equal(b, "Hello world");
    assert.equal(calls, 1);
    const c = await h.invoke("translateText", "Merhaba dünya", "auto", "en");
    assert.equal(c, "Hello world");
    assert.equal(calls, 1);
  });

  await test("çeviri: 429 + Retry-After sonrası aynı sunucuda başarılı olur", async () => {
    let calls = 0;
    const h = loadBackground({
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) return makeResponse(429, "yavaş", { "Retry-After": "2" });
        if (calls === 2) return makeResponse(503, "meşgul");
        return makeResponse(200, translationBody("Tamam"));
      }
    });
    const out = await h.invoke("translateText", "Tamam", "auto", "tr");
    assert.equal(out, "Tamam");
    assert.equal(calls, 3);
    assert.equal(h.sleepCalls.length, 2);
    assert.equal(h.sleepCalls[0], 2000);
    assert.ok(h.sleepCalls[1] >= 1400 && h.sleepCalls[1] <= 1650, "ikinci bekleme: " + h.sleepCalls[1]);
  });

  await test("çeviri: birincil sunucu 503 ise yedek sunucuya geçer", async () => {
    const urls = [];
    const h = loadBackground({
      fetchImpl: async (url) => {
        urls.push(url);
        if (url.includes("translate.googleapis.com")) return makeResponse(503, "yok", { "Retry-After": "120" });
        return makeResponse(200, translationBody("Yedek"));
      }
    });
    const out = await h.invoke("translateText", "Yedek", "auto", "tr");
    assert.equal(out, "Yedek");
    assert.ok(urls.length === 4);
    assert.ok(urls.slice(0, 3).every((u) => u.includes("translate.googleapis.com")));
    assert.ok(urls[3].includes("translate.google.com"));
    assert.ok(h.sleepCalls.every((ms) => ms <= 8000), "beklemeler 8 sn ile sınırlı: " + h.sleepCalls);
  });

  await test("çeviri: 400 gibi kalıcı hata yeniden denenmez ve yedek sunucuya gitmez", async () => {
    let calls = 0;
    const h = loadBackground({
      fetchImpl: async () => {
        calls += 1;
        return makeResponse(400, "kötü istek");
      }
    });
    const res = await h.dispatch({ type: "TRANSLATE_TEXT", text: "Deneme", sourceLang: "auto", targetLang: "tr" }).response;
    assert.equal(res.ok, false);
    assert.match(res.error, /\(400\)/);
    assert.equal(calls, 1);
  });

  await test("çeviri: Retry-After HTTP tarihi ve gecikme sınırları", () => {
    const h = loadBackground({ startTime: 1_700_000_000_000 });
    assert.equal(h.run('parseRetryAfterMs("3")'), 3000);
    assert.equal(h.run('parseRetryAfterMs("-3")'), null);
    const future = new Date(1_700_000_000_000 + 4000).toUTCString();
    const ms = h.run(`parseRetryAfterMs(${JSON.stringify(future)})`);
    assert.ok(ms > 2000 && ms <= 4000, "tarih farkı: " + ms);
    const d0 = h.run("computeRetryDelay(0, null, 100000)");
    assert.ok(d0 >= 700 && d0 <= 950, "ilk gecikme: " + d0);
    assert.equal(h.run("computeRetryDelay(10, null, 100000)"), 8000);
    assert.equal(h.run("computeRetryDelay(0, null, 500)"), 500);
    assert.equal(h.run("computeRetryDelay(0, null, 0)"), 0);
  });

  await test("çeviri: yanıt boyutu ve süre aşımı sınırları", async () => {
    const h = loadBackground({
      fetchImpl: async () => makeResponse(200, "x".repeat(1024 * 1024 + 5))
    });
    const res = await h.invoke("translateText", "Büyük", "auto", "tr").then(
      () => ({ ok: true }),
      (err) => ({ ok: false, error: err.message })
    );
    assert.equal(res.ok, false);

    const h2 = loadBackground({
      fetchImpl: async (url, init) => new Promise((resolve, reject) => {
        if (init && init.signal) {
          init.signal.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        }
      })
    });
    const started = Date.now();
    let rejected = false;
    try {
      await h2.invoke("fetchTextWithTimeout", "https://translate.googleapis.com/x", {}, 25);
    } catch (err) {
      rejected = err.name === "AbortError";
    }
    assert.equal(rejected, true);
    assert.ok(Date.now() - started < 1000);
  });

  await test("çeviri: çok uzun metin ve geçersiz tür reddedilir", async () => {
    const h = loadBackground();
    const r1 = await h.dispatch({ type: "TRANSLATE_TEXT", text: "a".repeat(5001) }).response;
    assert.equal(r1.ok, false);
    assert.match(r1.error, /çok uzun/);
    const r2 = await h.dispatch({ type: "TRANSLATE_TEXT", text: 42 }).response;
    assert.equal(r2.ok, false);
    assert.match(r2.error, /Geçersiz/);
    const r3 = await h.invoke("translateText", null, "auto", "tr").then(() => null, (err) => err);
    assert.ok(r3 && typeof r3.message === "string");
  });

  await test("önbellek: TTL ve LRU sınırı (100 kayıt)", () => {
    const h = loadBackground({ startTime: 10_000 });
    for (let i = 0; i < 100; i++) h.run(`cacheSet("k${i}", "v${i}")`);
    assert.equal(h.run("translationCache.size"), 100);
    assert.equal(h.run('cacheGet("k0")'), "v0");
    h.run('cacheSet("k100", "v100")');
    assert.equal(h.run("translationCache.size"), 100);
    assert.equal(h.run('cacheGet("k0")'), "v0");
    assert.equal(h.run('cacheGet("k1")'), null);
    h.advance(31 * 60 * 1000);
    assert.equal(h.run('cacheGet("k0")'), null);
  });

  await test("mesaj: GET_SELECTION enjeksiyonu seçimi sınırlar ve vekil çifti bozmaz", async () => {
    const h = loadBackground({
      executeScript: async () => [{ result: "" }]
    });
    await h.dispatch({ type: "GET_SELECTION" }).response;
    assert.equal(h.executed.length, 1);
    const arg = h.executed[0];
    assert.equal(arg.args[0], 5001);
    const fn = new Function("window", `return (${arg.func.toString()})(${JSON.stringify(arg.args[0])});`);
    const text = fn({ getSelection: () => ({ toString: () => "a".repeat(4999) + "😀" + "b".repeat(100) }) });
    assert.equal(text.length <= 5001, true);
    assert.equal(text, "a".repeat(4999) + "😀");
  });

  console.log("background.js - seslendirme ve yarış durumları");

  await test("okuma: offscreen başlatma, ayar birleştirme ve genel durdurma", async () => {
    const h = loadBackground({
      hasDocument: true,
      runtimeSendMessage: async (msg) => {
        if (msg.target === "offscreen" && msg.type === "SPEAK") return { ok: true };
        return { ok: true };
      }
    });
    const res = await h.dispatch({
      type: "SPEAK_TEXT",
      text: "Merhaba dünya",
      settings: { rate: 1.5, targetLang: "tr", enabled: false, extra: 1 }
    }).response;
    assert.equal(res.ok, true);
    assert.equal(res.mode, "offscreen");
    assert.ok(res.id);
    const speakMsg = h.sent.find((m) => m.target === "offscreen" && m.type === "SPEAK");
    assert.ok(speakMsg);
    assert.equal(Array.from(speakMsg.chunks).join("|"), "Merhaba dünya");
    assert.equal(speakMsg.settings.rate, 1.5);
    assert.equal(speakMsg.settings.targetLang, "tr");
    assert.ok(!Object.prototype.hasOwnProperty.call(speakMsg.settings, "extra"));
    assert.equal(h.run("activeSpeechInfo && activeSpeechInfo.id"), res.id);

    const stop = await h.dispatch({ type: "STOP_SPEAKING" }).response;
    assert.equal(stop.ok, true);
    assert.ok(h.sent.some((m) => m.target === "offscreen" && m.type === "STOP" && !m.id));
    assert.equal(h.run("activeSpeechInfo"), null);
  });

  await test("okuma: hedefli STOP_SPEAKING yalnızca eşleşen kimliği durdurur", async () => {
    const h = loadBackground({
      hasDocument: true,
      runtimeSendMessage: async () => ({ ok: true })
    });
    const res = await h.dispatch({ type: "SPEAK_TEXT", text: "Bekle" }).response;
    assert.equal(res.ok, true);
    await h.dispatch({ type: "STOP_SPEAKING", speechId: "baska-id" }).response;
    assert.equal(h.run("activeSpeechInfo && activeSpeechInfo.id"), res.id);
    assert.ok(!h.sent.some((m) => m.target === "offscreen" && m.type === "STOP"));
    await h.dispatch({ type: "STOP_SPEAKING", speechId: res.id }).response;
    assert.equal(h.run("activeSpeechInfo"), null);
    assert.ok(h.sent.some((m) => m.target === "offscreen" && m.type === "STOP" && m.id === res.id));
  });

  await test("okuma: eklenti kapatılınca aktif okuma iptal edilir ve yeni okuma reddedilir", async () => {
    const h = loadBackground({
      hasDocument: true,
      runtimeSendMessage: async () => ({ ok: true })
    });
    const res = await h.dispatch({ type: "SPEAK_TEXT", text: "Kapatmadan önce" }).response;
    assert.equal(res.ok, true);
    const save = await h.dispatch({ type: "SAVE_SETTINGS", settings: { enabled: false, extra: 1 } }).response;
    assert.equal(save.ok, true);
    assert.equal(save.settings.enabled, false);
    assert.equal(h.run("activeSpeechInfo"), null);
    assert.ok(h.sent.some((m) => m.target === "offscreen" && m.type === "STOP"));
    const blocked = await h.dispatch({ type: "SPEAK_TEXT", text: "Şimdi olmaz" }).response;
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, "DISABLED");
  });

  await test("okuma: yanıt beklenirken gelen STOP eski SPEAK'i CANCELLED yapar", async () => {
    let releaseSpeak;
    const speakGate = new Promise((resolve) => { releaseSpeak = resolve; });
    const h = loadBackground({
      hasDocument: true,
      runtimeSendMessage: async (msg) => {
        if (msg.target === "offscreen" && msg.type === "SPEAK") return speakGate;
        return { ok: true };
      }
    });
    const pending = h.dispatch({ type: "SPEAK_TEXT", text: "Yarış" });
    await waitFor(() => h.sent.some((m) => m.target === "offscreen" && m.type === "SPEAK"));
    const stop = await h.dispatch({ type: "STOP_SPEAKING" }).response;
    assert.equal(stop.ok, true);
    releaseSpeak({ ok: true });
    const res = await pending.response;
    assert.equal(res.ok, false);
    assert.equal(res.code, "CANCELLED");
    assert.equal(h.run("activeSpeechInfo"), null);
  });

  await test("okuma: SPEECH_FINISHED yalnızca eşleşen kimlik ve popup hedefiyle iletilir", async () => {
    const h = loadBackground({
      hasDocument: true,
      runtimeSendMessage: async () => ({ ok: true })
    });
    const res = await h.dispatch({ type: "SPEAK_TEXT", text: "Bitirme" }).response;
    await h.dispatch({ type: "SPEECH_FINISHED", id: "yanlış" }).response;
    assert.equal(h.run("activeSpeechInfo && activeSpeechInfo.id"), res.id);
    await h.dispatch({ type: "SPEECH_FINISHED", id: res.id }).response;
    assert.equal(h.run("activeSpeechInfo"), null);
    const forwarded = h.sent.filter((m) => m.target === "popup" && m.type === "SPEECH_FINISHED");
    assert.equal(forwarded.length, 2);
    assert.equal(forwarded[1].id, res.id);
    const longId = "x".repeat(200);
    await h.dispatch({ type: "SPEECH_FINISHED", id: longId }).response;
    const forwardedAfter = h.sent.filter((m) => m.target === "popup" && m.type === "SPEECH_FINISHED");
    assert.equal(forwardedAfter.length, 2);
    assert.equal(forwardedAfter[1].id, res.id);
  });

  await test("okuma: offscreen yoksa sekmeye enjekte eder, o da olmazsa SPEECH_FAILED döner", async () => {
    const h = loadBackground({ offscreen: false });
    const ok = await h.dispatch({ type: "SPEAK_TEXT", text: "Sekmede oku" }).response;
    assert.equal(ok.ok, true);
    assert.equal(ok.mode, "tab");
    assert.equal(h.run("activeSpeechInfo && activeSpeechInfo.mode"), "tab");
    assert.ok(h.executed.some((arg) => typeof arg.func === "function" && Array.isArray(arg.args) && arg.args[2] === ok.id));

    const h2 = loadBackground({
      offscreen: false,
      executeScript: async () => { throw new Error("enjeksiyon engellendi"); }
    });
    const bad = await h2.dispatch({ type: "SPEAK_TEXT", text: "Olmadı" }).response;
    assert.equal(bad.ok, false);
    assert.equal(bad.code, "SPEECH_FAILED");
    assert.equal(h2.run("activeSpeechInfo"), null);
  });

  await test("sağ tık akışı: seçimi çevirir, okur ve kapalıyken uyarı gösterir", async () => {
    const h = loadBackground({
      hasDocument: true,
      executeScript: async () => [{ result: "Good morning" }],
      runtimeSendMessage: async () => ({ ok: true }),
      fetchImpl: async (url) => {
        assert.ok(url.includes("tl=tr"));
        assert.ok(url.includes("q=Good%20morning"));
        return makeResponse(200, translationBody("Günaydın"));
      }
    });
    await h.listeners.menu({ menuItemId: "translateAndSpeak", selectionText: "fallback" }, { id: 7 });
    const speakMsg = h.sent.find((m) => m.target === "offscreen" && m.type === "SPEAK");
    assert.ok(speakMsg);
    assert.equal(speakMsg && Array.from(speakMsg.chunks).join("|"), "Günaydın");

    await h.dispatch({ type: "SAVE_SETTINGS", settings: { enabled: false } }).response;
    const execCount = h.executed.length;
    await h.listeners.menu({ menuItemId: "translateAndSpeak", selectionText: "x" }, { id: 7 });
    assert.ok(h.executed.length > execCount);
    const toast = h.executed[h.executed.length - 1];
    assert.match(toast.args[0], /Eklenti kapalı/);
    assert.equal(toast.args[1], true);
  });

  console.log("offscreen.js");

  await test("offscreen: parçaları sırayla okur, ses seçer, bitişi bildirir", async () => {
    const o = loadOffscreen();
    const res = await o.dispatch({
      target: "offscreen",
      type: "SPEAK",
      id: "s1",
      chunks: ["Bir", "İki", "Üç"],
      settings: { targetLang: "tr", rate: 99, pitch: 9, volume: 4, voiceURI: "" }
    });
    assert.equal(res.ok, true);
    assert.equal(o.utterances.length, 1);
    assert.equal(o.utterances[0].text, "Bir");
    assert.equal(o.utterances[0].lang, "tr-TR");
    assert.equal(o.utterances[0].voice.name, "TR Yerel");
    assert.equal(o.utterances[0].rate, 2);
    assert.equal(o.utterances[0].pitch, 2);
    assert.equal(o.utterances[0].volume, 1);

    o.utterances[0].onend();
    assert.equal(o.utterances.length, 2);
    assert.equal(o.utterances[1].text, "İki");
    o.utterances[1].onend();
    assert.equal(o.utterances.length, 3);
    assert.equal(o.utterances[2].text, "Üç");
    o.utterances[2].onend();
    assert.equal(o.utterances.length, 3);
    const finished = o.sent.filter((m) => m.target === "background" && m.type === "SPEECH_FINISHED");
    assert.equal(finished.length, 1);
    assert.equal(finished[0].id, "s1");
    assert.equal(o.run("activeSession"), null);
  });

  await test("offscreen: geçersiz parçaları temizler, ilk konuşma hatasında temizlenir", async () => {
    const o = loadOffscreen();
    o.throwSpeak = () => true;
    const bad = await o.dispatch({
      target: "offscreen", type: "SPEAK", id: "h1", chunks: [123, "Merhaba"], settings: {}
    });
    assert.equal(bad.ok, false);
    assert.equal(o.run("activeSession"), null);
    assert.equal(o.sent.filter((m) => m.type === "SPEECH_FINISHED").length, 0);

    o.throwSpeak = null;
    const ok = await o.dispatch({
      target: "offscreen", type: "SPEAK", id: "h2", chunks: [123, "  Merhaba\u0000   dünya  "], settings: {}
    });
    assert.equal(ok.ok, true);
    assert.equal(o.utterances.length, 2);
    assert.equal(o.utterances[1].text, "Merhaba dünya");
    await o.dispatch({ target: "offscreen", type: "STOP" });
    assert.equal(o.run("activeSession"), null);
  });

  await test("offscreen: hedefli ve genel durdurma eski oturumun olaylarını yalıtır", async () => {
    const o = loadOffscreen();
    await o.dispatch({ target: "offscreen", type: "SPEAK", id: "a", chunks: ["A1", "A2"], settings: {} });
    assert.equal(o.utterances.length, 1);
    await o.dispatch({ target: "offscreen", type: "STOP", id: "farklı" });
    assert.equal(o.run("activeSession && activeSession.id"), "a");
    await o.dispatch({ target: "offscreen", type: "STOP", id: "a" });
    assert.equal(o.run("activeSession"), null);
    o.utterances[0].onend();
    assert.equal(o.utterances.length, 1);
    assert.equal(o.sent.filter((m) => m.type === "SPEECH_FINISHED").length, 0);

    await o.dispatch({ target: "offscreen", type: "SPEAK", id: "b", chunks: ["B1", "B2"], settings: {} });
    const oldUtterance = o.utterances[0];
    assert.equal(o.utterances.length, 2);
    await o.dispatch({ target: "offscreen", type: "SPEAK", id: "c", chunks: ["C1"], settings: {} });
    assert.equal(o.utterances.length, 3);
    oldUtterance.onend();
    o.utterances[1].onend();
    assert.equal(o.utterances.length, 3);
    assert.equal(o.run("activeSession && activeSession.id"), "c");
    const oldSecond = o.utterances[2];
    await o.dispatch({ target: "offscreen", type: "SPEAK", id: "d", chunks: ["D1"], settings: {} });
    oldSecond.onend();
    o.utterances[3].onend();
    assert.equal(o.utterances.length, 4);
    const finished = o.sent.filter((m) => m.type === "SPEECH_FINISHED");
    assert.equal(finished.length, 1);
    assert.equal(finished[0].id, "d");
  });

  console.log("");
  console.log(`${passed} test geçti, ${failures.length} test başarısız.`);
  if (failures.length) {
    for (const f of failures) console.error("BAŞARISIZ:", f.name, "\n", f.err);
    process.exitCode = 1;
  }
})();
