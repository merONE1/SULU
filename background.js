importScripts("shared.js");

/* ---------- Ayarlar ---------- */
let settingsWriteChain = Promise.resolve();

function enqueueSettingsWrite(task) {
  const run = settingsWriteChain.then(task, task);
  settingsWriteChain = run.then(() => undefined, () => undefined);
  return run;
}

async function getSettings() {
  try {
    const stored = await chrome.storage.local.get(SETTINGS_KEYS);
    return sanitizeSettings(stored, DEFAULT_SETTINGS);
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

async function getSettingsSynced() {
  try {
    await settingsWriteChain;
  } catch (_) {}
  return getSettings();
}

/* ---------- Yardımcılar ---------- */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeSpeechId() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch (_) {}
  return `sp-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function chunkText(text, maxLen = 1400) {
  const chunks = [];
  let remaining = String(text || "").trim();
  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining);
      break;
    }
    let cut = remaining.lastIndexOf(" ", maxLen);
    if (cut < maxLen * 0.5) cut = remaining.lastIndexOf("\n", maxLen);
    if (cut < maxLen * 0.5) cut = maxLen;
    if (cut > 0 && cut < remaining.length) {
      const code = remaining.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff) {
        cut -= 1;
        if (cut === 0) cut = Math.min(remaining.length, maxLen + 1);
      }
    }
    if (cut <= 0) cut = Math.min(remaining.length, maxLen);
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  return chunks.filter(Boolean);
}

/* ---------- Çeviri: önbellek + zaman aşımı + yeniden deneme ---------- */
const translationCache = new Map(); // key -> { value, expires }
const pendingTranslations = new Map(); // key -> Promise
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 700;
const MAX_RETRY_DELAY_MS = 8000;
const FETCH_TIMEOUT_MS = 12000;
const TRANSLATE_DEADLINE_MS = 45000;
const MAX_RESPONSE_CHARS = 1024 * 1024;

const TRANSLATE_HOSTS = [
  "https://translate.googleapis.com/translate_a/single",
  "https://translate.google.com/translate_a/single"
];

function cacheKey(sourceLang, targetLang, text) {
  return `${sourceLang}|${targetLang}|${text}`;
}

function pruneTranslationCache(now = Date.now()) {
  for (const [key, entry] of translationCache) {
    if (!entry || entry.expires <= now) translationCache.delete(key);
  }
  while (translationCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    translationCache.delete(oldestKey);
  }
}

function cacheGet(key) {
  const entry = translationCache.get(key);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    translationCache.delete(key);
    return null;
  }
  translationCache.delete(key);
  translationCache.set(key, entry);
  return entry.value;
}

function cacheSet(key, value) {
  if (translationCache.has(key)) translationCache.delete(key);
  translationCache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
  pruneTranslationCache();
}

function isRetryableStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function parseRetryAfterMs(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const seconds = Number(raw);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
  }
  const at = Date.parse(raw);
  if (!Number.isFinite(at)) return null;
  const diff = at - Date.now();
  return diff > 0 ? diff : null;
}

function computeRetryDelay(attempt, retryAfterHeader, remainingMs) {
  if (remainingMs <= 0) return 0;
  let delay = BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 250;
  const retryAfter = parseRetryAfterMs(retryAfterHeader);
  if (retryAfter !== null) delay = retryAfter;
  return Math.max(0, Math.min(delay, MAX_RETRY_DELAY_MS, remainingMs));
}

async function fetchTextWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const contentTypeLength = response.headers && response.headers.get
      ? Number(response.headers.get("content-length"))
      : NaN;
    if (Number.isFinite(contentTypeLength) && contentTypeLength > MAX_RESPONSE_CHARS) {
      throw new Error("Çeviri yanıtı çok büyük.");
    }
    const text = await response.text();
    if (text.length > MAX_RESPONSE_CHARS) throw new Error("Çeviri yanıtı çok büyük.");
    return { response, text };
  } finally {
    clearTimeout(timer);
  }
}

function buildTranslateUrl(base, chunk, sourceLang, targetLang) {
  return `${base}?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(chunk)}`;
}

function parseTranslation(data) {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return "";
  return data[0]
    .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0] : ""))
    .join("");
}

async function requestChunk(chunk, sourceLang, targetLang, deadline) {
  let sawRateLimit = false;
  let sawServerStatus = 0;
  let sawEmpty = false;
  let sawTimeout = false;
  let nonRetryableStatus = 0;

  for (const base of TRANSLATE_HOSTS) {
    let hostAttempted = false;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      hostAttempted = true;

      let response = null;
      let text = "";
      try {
        const result = await fetchTextWithTimeout(
          buildTranslateUrl(base, chunk, sourceLang, targetLang),
          { cache: "no-store" },
          Math.min(FETCH_TIMEOUT_MS, remaining)
        );
        response = result.response;
        text = result.text;
      } catch (err) {
        if (err && err.name === "AbortError") sawTimeout = true;
        if (attempt < MAX_RETRIES - 1) {
          const waitMs = computeRetryDelay(attempt, null, deadline - Date.now());
          if (waitMs > 0) await sleep(waitMs);
        }
        continue;
      }

      if (response.ok) {
        let data;
        try {
          data = JSON.parse(text);
        } catch (_) {
          if (attempt < MAX_RETRIES - 1) {
            const waitMs = computeRetryDelay(attempt, null, deadline - Date.now());
            if (waitMs > 0) await sleep(waitMs);
          }
          continue;
        }
        const translated = parseTranslation(data);
        if (translated) return translated;
        sawEmpty = true;
        break;
      }

      const status = response.status;
      if (!isRetryableStatus(status)) {
        nonRetryableStatus = status;
        break;
      }

      if (status === 429) sawRateLimit = true;
      else sawServerStatus = status;

      if (attempt < MAX_RETRIES - 1) {
        const retryAfter = response.headers && response.headers.get ? response.headers.get("Retry-After") : null;
        const waitMs = computeRetryDelay(attempt, retryAfter, deadline - Date.now());
        if (waitMs > 0) await sleep(waitMs);
      }
    }

    if (nonRetryableStatus) break;
    if (!hostAttempted) break;
    if (deadline - Date.now() <= 0) break;
  }

  if (nonRetryableStatus) {
    throw new Error(`Çeviri isteği başarısız (${nonRetryableStatus}). Lütfen tekrar deneyin.`);
  }
  if (sawRateLimit) {
    throw new Error("Çeviri servisi şu an çok yoğun (429). Lütfen birkaç saniye sonra tekrar deneyin.");
  }
  if (sawServerStatus) {
    throw new Error(`Çeviri servisi geçici olarak kullanılamıyor (${sawServerStatus}). Lütfen tekrar deneyin.`);
  }
  if (sawEmpty) throw new Error("Çeviri boş döndü.");
  if (sawTimeout || Date.now() >= deadline) {
    throw new Error("Çeviri zaman aşımına uğradı. Lütfen tekrar deneyin.");
  }
  throw new Error("Çeviri servisine ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.");
}

async function translateText(text, sourceLang, targetLang) {
  if (typeof text !== "string") throw new Error("Geçersiz metin.");
  const clean = text.trim();
  if (!clean) return "";
  if (clean.length > MAX_TEXT_LENGTH) {
    throw new Error(`Metin çok uzun. En fazla ${MAX_TEXT_LENGTH} karakter çevrilebilir.`);
  }

  const src = sanitizeLanguage(sourceLang, DEFAULT_SETTINGS.sourceLang, true);
  const tgt = sanitizeLanguage(targetLang, DEFAULT_SETTINGS.targetLang, false);
  const key = cacheKey(src, tgt, clean);

  const cached = cacheGet(key);
  if (cached !== null) return cached;
  if (pendingTranslations.has(key)) return pendingTranslations.get(key);

  const deadline = Date.now() + TRANSLATE_DEADLINE_MS;
  const job = (async () => {
    const chunks = chunkText(clean);
    const results = [];
    for (let i = 0; i < chunks.length; i++) {
      if (Date.now() >= deadline) {
        throw new Error("Çeviri zaman aşımına uğradı. Lütfen tekrar deneyin.");
      }
      const translated = await requestChunk(chunks[i], src, tgt, deadline);
      results.push(translated);
      if (i < chunks.length - 1) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error("Çeviri zaman aşımına uğradı. Lütfen tekrar deneyin.");
        await sleep(Math.min(120, remaining));
      }
    }
    const value = results.join(" ").trim();
    if (value) cacheSet(key, value);
    return value;
  })();

  pendingTranslations.set(key, job);
  try {
    return await job;
  } finally {
    pendingTranslations.delete(key);
  }
}

/* ---------- Sayfa üzeri bildirim / rozet ---------- */
async function showToast(tabId, message, isError = false) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [String(message || ""), Boolean(isError)],
      func: (msg, err) => {
        const existing = document.getElementById("__sulu_toast__");
        if (existing) existing.remove();
        const el = document.createElement("div");
        el.id = "__sulu_toast__";
        el.textContent = msg;
        Object.assign(el.style, {
          position: "fixed",
          right: "20px",
          bottom: "20px",
          maxWidth: "360px",
          padding: "12px 16px",
          background: err ? "rgba(180, 40, 60, 0.95)" : "rgba(20, 60, 120, 0.95)",
          color: "#fff",
          font: "14px/1.4 -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
          borderRadius: "10px",
          boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
          zIndex: "2147483647",
          whiteSpace: "pre-wrap"
        });
        document.documentElement.appendChild(el);
        setTimeout(() => el.remove(), 3200);
      }
    });
  } catch (_) {
    // chrome://, edge:// gibi sayfalarda enjeksiyon yapılamaz
  }
}

async function flashBadge(tabId, text = "!") {
  try {
    if (chrome.action && chrome.action.setBadgeBackgroundColor) {
      await chrome.action.setBadgeBackgroundColor({ color: "#c0392b" });
    }
    await chrome.action.setBadgeText({ tabId, text });
    setTimeout(async () => {
      try {
        await chrome.action.setBadgeText({ tabId, text: "" });
      } catch (_) {}
    }, 4000);
  } catch (_) {}
}

/* ---------- Sekmeye enjekte ederek okuma (yedek yol) ---------- */
async function speakInTab(tabId, chunks, settings, speechId = "") {
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [chunks, settings, speechId],
    func: (rawChunks, opts, id) => {
      const synth = window.speechSynthesis;
      if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
        throw new Error("Seslendirme desteklenmiyor.");
      }

      const clamp = (value, min, max, fallback) => {
        const n = Number(value);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
      };
      const chunksIn = Array.isArray(rawChunks) ? rawChunks : [];
      const list = [];
      for (let i = 0; i < chunksIn.length && list.length < 400; i++) {
        if (typeof chunksIn[i] === "string") {
          const part = chunksIn[i].trim().slice(0, 500);
          if (part) list.push(part);
        }
      }
      if (!list.length) throw new Error("Metin boş.");

      const langPattern = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;
      const targetLang = typeof opts.targetLang === "string" && langPattern.test(opts.targetLang) ? opts.targetLang : "tr";
      const voiceURI = typeof opts.voiceURI === "string" ? opts.voiceURI.slice(0, 256) : "";
      const rawVoiceLang = typeof opts.voiceLang === "string" ? opts.voiceLang.replace(/_/g, "-") : targetLang;
      const voiceLang = langPattern.test(rawVoiceLang) ? rawVoiceLang : targetLang;
      const rate = clamp(opts.rate, 0.5, 2, 1);
      const pitch = clamp(opts.pitch, 0, 2, 1);
      const volume = clamp(opts.volume, 0, 1, 1);
      const safeId = typeof id === "string" ? id.slice(0, 128) : "";

      const previous = globalThis.__suluSpeechSession;
      if (previous) {
        previous.cancelled = true;
        previous.finished = true;
        if (previous.timer) clearTimeout(previous.timer);
      }
      const session = {
        id: safeId, cancelled: false, finished: false, timer: null,
        chunks: list, index: 0, chosen: null, rate, pitch, volume,
        targetLang, voiceURI, voiceLang
      };
      globalThis.__suluSpeechSession = session;
      try { synth.cancel(); } catch (_) {}

      const isActive = () => globalThis.__suluSpeechSession === session && !session.cancelled && !session.finished;

      const notifyFinished = () => {
        try {
          const p = chrome.runtime.sendMessage({ target: "background", type: "SPEECH_FINISHED", id: safeId });
          if (p && p.catch) p.catch(() => {});
        } catch (_) {}
      };

      const finishSession = () => {
        if (session.finished) return;
        session.finished = true;
        if (session.timer) { clearTimeout(session.timer); session.timer = null; }
        if (globalThis.__suluSpeechSession === session) globalThis.__suluSpeechSession = null;
        notifyFinished();
      };

      const getVoicesReady = () => new Promise((resolve) => {
        let settled = false;
        let timer = null;
        let immediate = [];
        try { immediate = synth.getVoices() || []; } catch (_) {}
        if (immediate.length) { resolve(immediate); return; }
        const done = () => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          try { synth.removeEventListener("voiceschanged", done); } catch (_) {}
          let voices = [];
          try { voices = synth.getVoices() || []; } catch (_) {}
          resolve(voices);
        };
        try { synth.addEventListener("voiceschanged", done); } catch (_) { synth.onvoiceschanged = done; }
        timer = setTimeout(done, 1200);
      });

      const pickVoice = (voices) => {
        const available = (voices || []).filter((v) => v && typeof v === "object");
        if (voiceURI) {
          const exact = available.find((v) => v.voiceURI === voiceURI || v.name === voiceURI);
          if (exact) return exact;
        }
        const lang = voiceLang.toLowerCase();
        const langMatches = available.filter((v) => String(v.lang || "").toLowerCase().startsWith(lang));
        if (langMatches.length) return langMatches.find((v) => v.localService) || langMatches[0];
        const target = targetLang.toLowerCase();
        const targetMatches = available.filter((v) => String(v.lang || "").toLowerCase().startsWith(target));
        if (targetMatches.length) return targetMatches.find((v) => v.localService) || targetMatches[0];
        return null;
      };

      const queueChunk = () => {
        if (!isActive()) return;
        if (session.index >= session.chunks.length) {
          finishSession();
          return;
        }
        const chunk = session.chunks[session.index];
        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.lang = (session.chosen && session.chosen.lang) || session.targetLang;
        if (session.chosen) utterance.voice = session.chosen;
        utterance.rate = session.rate;
        utterance.pitch = session.pitch;
        utterance.volume = session.volume;

        let settled = false;
        const settle = (ok) => {
          if (settled) return;
          settled = true;
          if (session.timer) { clearTimeout(session.timer); session.timer = null; }
          if (!isActive()) return;
          if (ok) {
            session.index += 1;
            queueChunk();
          } else {
            finishSession();
          }
        };
        utterance.onend = () => settle(true);
        utterance.onerror = () => settle(false);
        const timeoutMs = Math.min(120000, Math.max(15000, 10000 + (chunk.length * 300) / Math.max(0.5, session.rate)));
        session.timer = setTimeout(() => {
          if (!isActive()) return;
          try { synth.cancel(); } catch (_) {}
          finishSession();
        }, timeoutMs);
        synth.speak(utterance);
      };

      getVoicesReady().then((voices) => {
        if (!isActive()) return;
        session.chosen = pickVoice(voices);
        try {
          queueChunk();
        } catch (_) {
          finishSession();
        }
      }).catch(() => {
        if (isActive()) finishSession();
      });
    }
  });
}

async function stopInTab(tabId, expectedId = null) {
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [typeof expectedId === "string" && expectedId ? expectedId : ""],
    func: (expected) => {
      const session = globalThis.__suluSpeechSession;
      if (expected) {
        if (!session || session.id !== expected) return;
      }
      if (session) {
        session.cancelled = true;
        session.finished = true;
        if (session.timer) clearTimeout(session.timer);
        globalThis.__suluSpeechSession = null;
      }
      try {
        if (window.speechSynthesis) window.speechSynthesis.cancel();
      } catch (_) {}
    }
  });
}

async function getSelectionFromTab(tabId) {
  const limit = MAX_TEXT_LENGTH + 1;
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    args: [limit],
    func: (maxLen) => {
      const raw = window.getSelection ? String(window.getSelection() || "") : "";
      const sel = raw.trim();
      if (sel.length <= maxLen) return sel;
      let cut = maxLen;
      const code = sel.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff && cut > 1) cut -= 1;
      return sel.slice(0, cut);
    }
  });
  return results && results[0] && typeof results[0].result === "string" ? results[0].result : "";
}

/* ---------- Offscreen seslendirme ---------- */
let creatingOffscreen = null;

async function ensureOffscreen() {
  if (!chrome.offscreen || !chrome.offscreen.createDocument) {
    throw new Error("Offscreen API desteklenmiyor.");
  }
  if (typeof chrome.offscreen.hasDocument === "function") {
    const exists = await chrome.offscreen.hasDocument();
    if (exists) return;
  }
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }
  creatingOffscreen = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: "offscreen.html",
        reasons: ["AUDIO_PLAYBACK"],
        justification: "Read translated text aloud with speech synthesis while the popup is closed."
      });
    } catch (err) {
      const msg = String((err && err.message) || err);
      if (!/single offscreen|already exists|existing offscreen/i.test(msg)) throw err;
    }
  })();
  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

/* ---------- Konuşma durumu / durdurma ---------- */
let speechEpoch = 0;
let selectionFlowToken = 0;
let activeSpeechInfo = null; // { id, mode: "pending"|"offscreen"|"tab", tabId }
let outputStopChain = Promise.resolve();

function canceledResult() {
  return { ok: false, code: "CANCELLED", error: "Okuma iptal edildi." };
}

async function performStopOutputs(info) {
  const tasks = [];
  if (chrome.offscreen) {
    tasks.push((async () => {
      try {
        await chrome.runtime.sendMessage({ target: "offscreen", type: "STOP" });
      } catch (_) {}
    })());
  }
  const tabIds = new Set();
  if (info && info.tabId) tabIds.add(info.tabId);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) tabIds.add(tab.id);
  } catch (_) {}
  for (const id of tabIds) tasks.push(stopInTab(id).catch(() => {}));
  await Promise.allSettled(tasks);
}

function requestStopOutputs() {
  const info = activeSpeechInfo;
  activeSpeechInfo = null;
  const run = outputStopChain.then(() => performStopOutputs(info), () => performStopOutputs(info));
  outputStopChain = run.then(() => undefined, () => undefined);
  return run;
}

async function stopSpeechOutputsFor(info) {
  if (!info || !info.id) return;
  const tasks = [];
  if (!info.tabId && chrome.offscreen) {
    tasks.push((async () => {
      try {
        await chrome.runtime.sendMessage({ target: "offscreen", type: "STOP", id: info.id });
      } catch (_) {}
    })());
  }
  if (info.tabId) tasks.push(stopInTab(info.tabId, info.id).catch(() => {}));
  await Promise.allSettled(tasks);
}

async function stopSpeechById(id) {
  if (typeof id !== "string" || !id) return false;
  const info = activeSpeechInfo;
  if (!info || info.id !== id) return false;
  speechEpoch += 1;
  activeSpeechInfo = null;
  await stopSpeechOutputsFor(info);
  return true;
}

async function stopSpeakingEverywhere() {
  speechEpoch += 1;
  selectionFlowToken += 1;
  await requestStopOutputs();
}

async function speakText(text, overrides = {}) {
  const epoch = ++speechEpoch;
  const clean = cleanSpeechText(text, MAX_SPEECH_LENGTH);
  if (!clean) return { ok: false, code: "EMPTY", error: "Metin boş." };

  let stored;
  try {
    stored = await getSettingsSynced();
  } catch (_) {
    stored = { ...DEFAULT_SETTINGS };
  }
  if (epoch !== speechEpoch) return canceledResult();
  if (!stored.enabled) return { ok: false, code: "DISABLED", error: "Eklenti kapalı." };

  const speechSettings = mergeSpeechSettings(stored, overrides);
  const speechId = makeSpeechId();
  const chunks = splitSpeechChunks(clean);
  if (!chunks.length) return { ok: false, code: "EMPTY", error: "Metin boş." };

  try {
    await outputStopChain;
  } catch (_) {}
  if (epoch !== speechEpoch) return canceledResult();

  const previous = activeSpeechInfo;
  const info = { id: speechId, mode: "pending", tabId: null };
  activeSpeechInfo = info;
  await stopSpeechOutputsFor(previous);
  if (epoch !== speechEpoch) {
    if (activeSpeechInfo === info) activeSpeechInfo = null;
    return canceledResult();
  }

  // 1) Tercih edilen yol: offscreen belgesi
  if (chrome.offscreen && chrome.offscreen.createDocument) {
    try {
      await ensureOffscreen();
      if (epoch !== speechEpoch) {
        if (activeSpeechInfo === info) activeSpeechInfo = null;
        return canceledResult();
      }
      const response = await chrome.runtime.sendMessage({
        target: "offscreen",
        type: "SPEAK",
        id: speechId,
        chunks,
        settings: speechSettings
      });
      if (epoch !== speechEpoch) {
        if (activeSpeechInfo === info) activeSpeechInfo = null;
        return canceledResult();
      }
      if (response && response.ok) {
        info.mode = "offscreen";
        return { ok: true, mode: "offscreen", id: speechId };
      }
      throw new Error((response && response.error) || "Offscreen okuma başarısız.");
    } catch (err) {
      if (epoch !== speechEpoch) {
        if (activeSpeechInfo === info) activeSpeechInfo = null;
        return canceledResult();
      }
      console.warn("Offscreen okuma başarısız, sekmeye geçiliyor:", err);
      if (epoch !== speechEpoch) {
        if (activeSpeechInfo === info) activeSpeechInfo = null;
        return canceledResult();
      }
    }
  }

  // 2) Yedek: aktif sekmeye enjekte et
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (epoch !== speechEpoch) {
      if (activeSpeechInfo === info) activeSpeechInfo = null;
      return canceledResult();
    }
    if (tab && tab.id) {
      info.mode = "tab";
      info.tabId = tab.id;
      await speakInTab(tab.id, chunks, speechSettings, speechId);
      if (epoch !== speechEpoch) {
        await stopInTab(tab.id, speechId).catch(() => {});
        if (activeSpeechInfo === info) activeSpeechInfo = null;
        return canceledResult();
      }
      return { ok: true, mode: "tab", id: speechId };
    }
  } catch (err) {
    if (epoch !== speechEpoch) {
      if (activeSpeechInfo === info) activeSpeechInfo = null;
      return canceledResult();
    }
    console.warn("Sekmede okuma başarısız:", err);
  }

  if (activeSpeechInfo === info) activeSpeechInfo = null;
  return { ok: false, code: "SPEECH_FAILED", error: "Sesli okuma başlatılamadı. Bu sayfada izin olmayabilir." };
}

/* ---------- Çevir ve oku akışı ---------- */
async function translateAndSpeakSelection(tab, fallbackText = "") {
  if (!tab || !tab.id) return;

  const settings = await getSettingsSynced();
  if (!settings.enabled) {
    await showToast(tab.id, "Eklenti kapalı. Açmak için eklenti simgesine tıklayın.", true);
    return;
  }

  const token = ++selectionFlowToken;
  speechEpoch += 1;
  await requestStopOutputs();
  if (token !== selectionFlowToken) return;

  try {
    let selectedText = "";
    try {
      selectedText = await getSelectionFromTab(tab.id);
    } catch (_) {}
    if (token !== selectionFlowToken) return;
    if (selectedText.length > MAX_TEXT_LENGTH) {
      await showToast(tab.id, `Metin çok uzun. En fazla ${MAX_TEXT_LENGTH} karakter çevrilebilir.`, true);
      return;
    }
    if (!selectedText && typeof fallbackText === "string") selectedText = fallbackText.trim();
    if (token !== selectionFlowToken) return;
    if (selectedText.length > MAX_TEXT_LENGTH) {
      await showToast(tab.id, `Metin çok uzun. En fazla ${MAX_TEXT_LENGTH} karakter çevrilebilir.`, true);
      return;
    }
    if (!selectedText) {
      await showToast(tab.id, "Önce sayfada bir metin seçin.", true);
      return;
    }

    await showToast(tab.id, "Çevriliyor...");
    if (token !== selectionFlowToken) return;
    const translated = await translateText(selectedText, settings.sourceLang, settings.targetLang);
    if (token !== selectionFlowToken) return;
    if (!translated) {
      await showToast(tab.id, "Çeviri boş döndü.", true);
      return;
    }

    const result = await speakText(translated, settings);
    if (token !== selectionFlowToken) return;
    if (!result.ok) {
      if (result.code === "CANCELLED") return;
      if (result.code === "DISABLED") {
        await showToast(tab.id, "Eklenti kapalı. Açmak için eklenti simgesine tıklayın.", true);
        return;
      }
      throw new Error(result.error || "Ses başlatılamadı.");
    }
  } catch (error) {
    if (token !== selectionFlowToken) return;
    console.error("Çeviri/okuma hatası:", error);
    await showToast(tab.id, "Hata: " + (error && error.message ? error.message : "İşlem başarısız."), true);
    await flashBadge(tab.id);
  }
}

/* ---------- Menüler ---------- */
async function ensureMenus() {
  try {
    await chrome.contextMenus.removeAll();
  } catch (_) {}
  try {
    chrome.contextMenus.create({
      id: "translateAndSpeak",
      title: "Seçili metni çevir ve oku",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "stopSpeaking",
      title: "Okumayı durdur",
      contexts: ["all"]
    });
  } catch (err) {
    console.warn("Bağlam menüsü oluşturulamadı:", err);
  }
}

async function seedSettings() {
  try {
    const local = await chrome.storage.local.get(SETTINGS_KEYS);
    let sync = {};
    try {
      sync = await chrome.storage.sync.get(SETTINGS_KEYS);
    } catch (_) {}

    const merged = {};
    for (const key of SETTINGS_KEYS) {
      if (hasOwn(local, key)) merged[key] = local[key];
      else if (hasOwn(sync, key)) merged[key] = sync[key];
      else merged[key] = DEFAULT_SETTINGS[key];
    }
    const clean = sanitizeSettings(merged, DEFAULT_SETTINGS);
    await enqueueSettingsWrite(async () => {
      await chrome.storage.local.set(clean);
    });

    // Eski sürümden sync'te kalan ayar kopyalarını temizle (artık yalnızca yerel)
    try {
      const hadSync = SETTINGS_KEYS.some((key) => hasOwn(sync, key));
      if (hadSync) await chrome.storage.sync.remove(SETTINGS_KEYS);
    } catch (_) {}
  } catch (_) {}
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureMenus();
  await seedSettings();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureMenus();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || !tab.id || !info) return;
  if (info.menuItemId === "stopSpeaking") {
    await stopSpeakingEverywhere();
    return;
  }
  if (info.menuItemId === "translateAndSpeak") {
    await translateAndSpeakSelection(tab, info.selectionText || "");
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "stop-speaking") {
    await stopSpeakingEverywhere();
    return;
  }
  if (command === "translate-and-speak") {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id) await translateAndSpeakSelection(tab);
    } catch (err) {
      console.warn("Kısayol işlenemedi:", err);
    }
  }
});

/* ---------- Mesajlar ---------- */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;
  if (sender && sender.id && sender.id !== chrome.runtime.id) return false;
  if (message.target && message.target !== "background") return false;

  // Okuma bitince popup'a haber ver
  if (message.type === "SPEECH_FINISHED") {
    const id = typeof message.id === "string" && message.id.length > 0 && message.id.length <= 128 ? message.id : null;
    if (id) {
      if (activeSpeechInfo && activeSpeechInfo.id === id) activeSpeechInfo = null;
      try {
        const p = chrome.runtime.sendMessage({
          target: "popup",
          type: "SPEECH_FINISHED",
          id
        });
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    }
    sendResponse({ ok: true });
    return false;
  }

  (async () => {
    try {
      if (message.type === "GET_SETTINGS") {
        sendResponse({ ok: true, settings: await getSettingsSynced() });
        return;
      }

      if (message.type === "SAVE_SETTINGS") {
        if (!isPlainObject(message.settings)) {
          sendResponse({ ok: false, error: "Geçersiz ayarlar." });
          return;
        }
        const patch = message.settings;
        let stopPromise = null;
        if (patch.enabled === false) {
          speechEpoch += 1;
          selectionFlowToken += 1;
          stopPromise = requestStopOutputs();
        }
        const next = await enqueueSettingsWrite(async () => {
          const current = await getSettings();
          const merged = mergeSettings(current, patch);
          await chrome.storage.local.set(merged);
          return merged;
        });
        if (stopPromise) await stopPromise;
        sendResponse({ ok: true, settings: next });
        return;
      }

      if (message.type === "TRANSLATE_TEXT") {
        if (typeof message.text !== "string") {
          sendResponse({ ok: false, error: "Geçersiz metin." });
          return;
        }
        const flowToken = ++selectionFlowToken;
        speechEpoch += 1;
        await requestStopOutputs();
        if (flowToken !== selectionFlowToken) {
          sendResponse({ ok: false, code: "CANCELLED", error: "İşlem iptal edildi." });
          return;
        }
        const settings = await getSettingsSynced();
        if (flowToken !== selectionFlowToken) {
          sendResponse({ ok: false, code: "CANCELLED", error: "İşlem iptal edildi." });
          return;
        }
        if (!settings.enabled) {
          sendResponse({ ok: false, code: "DISABLED", error: "Eklenti kapalı." });
          return;
        }
        const sourceLang = sanitizeLanguage(message.sourceLang, settings.sourceLang, true);
        const targetLang = sanitizeLanguage(message.targetLang, settings.targetLang, false);
        const translated = await translateText(message.text, sourceLang, targetLang);
        if (flowToken !== selectionFlowToken) {
          sendResponse({ ok: false, code: "CANCELLED", error: "İşlem iptal edildi." });
          return;
        }
        sendResponse({ ok: true, translated });
        return;
      }

      if (message.type === "SPEAK_TEXT" || message.type === "SPEAK_IN_ACTIVE_TAB") {
        if (typeof message.text !== "string") {
          sendResponse({ ok: false, error: "Geçersiz metin." });
          return;
        }
        selectionFlowToken += 1;
        const result = await speakText(message.text, message.settings || {});
        sendResponse(result);
        return;
      }

      if (message.type === "STOP_SPEAKING") {
        if (typeof message.speechId === "string" && message.speechId) {
          await stopSpeechById(message.speechId);
        } else {
          await stopSpeakingEverywhere();
        }
        sendResponse({ ok: true });
        return;
      }

      if (message.type === "GET_SELECTION") {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.id) {
          sendResponse({ ok: false, error: "Aktif sekme bulunamadı." });
          return;
        }
        const text = await getSelectionFromTab(tab.id);
        sendResponse({ ok: true, text });
        return;
      }

      if (message.type === "STOP_IN_ACTIVE_TAB") {
        await stopSpeakingEverywhere();
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false, error: "Bilinmeyen istek." });
    } catch (error) {
      console.error("Mesaj işleme hatası:", error);
      sendResponse({ ok: false, error: error && error.message ? error.message : String(error) });
    }
  })();

  return true;
});
