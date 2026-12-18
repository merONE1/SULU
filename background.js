const DEFAULT_SETTINGS = {
  enabled: true,
  targetLang: "tr",
  sourceLang: "auto",
  rate: 1.0,
  pitch: 1.0,
  volume: 1.0,
  voiceURI: "",
  voiceLang: "tr"
};

const MAX_TEXT_LENGTH = 5000;

async function getSettings() {
  try {
    const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS, ...stored };
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeSpeechId() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch (_) {}
  return `sp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  return chunks.filter(Boolean);
}

/* ---------- Çeviri: önbellek + zaman aşımı + yeniden deneme ---------- */
const translationCache = new Map(); // key -> { value, expires }
const pendingTranslations = new Map(); // key -> Promise
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 dakika
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 700;
const FETCH_TIMEOUT_MS = 12000;

const TRANSLATE_HOSTS = [
  "https://translate.googleapis.com/translate_a/single",
  "https://translate.google.com/translate_a/single"
];

function cacheKey(sourceLang, targetLang, text) {
  return `${sourceLang}|${targetLang}|${text}`;
}

function isRetryableStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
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

async function requestChunk(chunk, sourceLang, targetLang) {
  let lastStatus = 0;
  let lastError = null;

  for (const base of TRANSLATE_HOSTS) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const response = await fetchWithTimeout(
          buildTranslateUrl(base, chunk, sourceLang, targetLang),
          { cache: "no-store" }
        );

        if (response.ok) {
          const data = await response.json();
          const text = parseTranslation(data);
          if (text) return text;
          lastError = new Error("Çeviri boş döndü.");
          break; // boş yanıt: diğer sunucuyu dene
        }

        lastStatus = response.status;
        if (!isRetryableStatus(response.status)) break;

        let delay = BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 250;
        const retryAfter = response.headers.get("Retry-After");
        if (retryAfter) {
          const seconds = Number(retryAfter);
          if (Number.isFinite(seconds) && seconds > 0) {
            delay = Math.min(seconds * 1000, 8000);
          }
        }
        await sleep(delay);
      } catch (err) {
        lastError = err;
        if (attempt < MAX_RETRIES - 1) {
          await sleep(BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 250);
        }
      }
    }

    // 429 dışındaki hatalarda ikinci sunucuyu denemeye gerek yok
    if (lastStatus !== 429 && !lastError) break;
  }

  if (lastStatus === 429) {
    throw new Error("Çeviri servisi şu an çok yoğun (429). Lütfen birkaç saniye sonra tekrar deneyin.");
  }
  if (lastStatus) {
    throw new Error(`Çeviri isteği başarısız (${lastStatus}). Lütfen tekrar deneyin.`);
  }
  if (lastError && lastError.message && /boş/i.test(lastError.message)) {
    throw lastError;
  }
  throw new Error("Çeviri servisine ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.");
}

async function translateText(text, sourceLang, targetLang) {
  const clean = String(text || "").trim();
  if (!clean) return "";

  if (clean.length > MAX_TEXT_LENGTH) {
    throw new Error(`Metin çok uzun. En fazla ${MAX_TEXT_LENGTH} karakter çevrilebilir.`);
  }

  const key = cacheKey(sourceLang, targetLang, clean);

  const cached = translationCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  if (cached) translationCache.delete(key);

  // Aynı metin aynı anda istenirse tek istek yap
  if (pendingTranslations.has(key)) return pendingTranslations.get(key);

  const job = (async () => {
    const chunks = chunkText(clean);
    const results = [];
    for (let i = 0; i < chunks.length; i++) {
      const translated = await requestChunk(chunks[i], sourceLang, targetLang);
      results.push(translated);
      if (i < chunks.length - 1) await sleep(120);
    }
    const value = results.join(" ").trim();
    translationCache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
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
      args: [message, isError],
      func: (msg, err) => {
        const existing = document.getElementById("__manifest_toast__");
        if (existing) existing.remove();
        const el = document.createElement("div");
        el.id = "__manifest_toast__";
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
async function speakInTab(tabId, text, settings, speechId = "") {
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [text, settings, speechId],
    func: async (textToSpeak, opts, id) => {
      function pickVoice(voices, voiceURI, voiceLang, targetLang) {
        if (voiceURI) {
          const exact = voices.find((v) => v.voiceURI === voiceURI || v.name === voiceURI);
          if (exact) return exact;
        }
        const lang = (voiceLang || targetLang || "tr").toLowerCase();
        const langMatches = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(lang));
        if (langMatches.length > 0) {
          const local = langMatches.find((v) => v.localService);
          return local || langMatches[0];
        }
        const target = (targetLang || "tr").toLowerCase();
        const targetMatches = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(target));
        if (targetMatches.length > 0) {
          return targetMatches.find((v) => v.localService) || targetMatches[0];
        }
        return null;
      }

      function getVoicesReady() {
        return new Promise((resolve) => {
          const voices = window.speechSynthesis.getVoices();
          if (voices && voices.length > 0) {
            resolve(voices);
            return;
          }
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            window.speechSynthesis.onvoiceschanged = null;
            resolve(window.speechSynthesis.getVoices() || []);
          };
          window.speechSynthesis.onvoiceschanged = finish;
          setTimeout(finish, 1200);
        });
      }

      function notifyFinished() {
        try {
          const p = chrome.runtime.sendMessage({ type: "SPEECH_FINISHED", id });
          if (p && p.catch) p.catch(() => {});
        } catch (_) {}
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(String(textToSpeak || ""));
      const target = opts.targetLang || "tr";
      utterance.lang = target;
      utterance.rate = typeof opts.rate === "number" ? opts.rate : 1.0;
      utterance.pitch = typeof opts.pitch === "number" ? opts.pitch : 1.0;
      utterance.volume = typeof opts.volume === "number" ? opts.volume : 1.0;

      const voices = await getVoicesReady();
      const chosen = pickVoice(voices, opts.voiceURI, opts.voiceLang, target);
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang || target;
      }

      utterance.onend = notifyFinished;
      utterance.onerror = notifyFinished;
      window.speechSynthesis.speak(utterance);
    }
  });
}

async function stopInTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => window.speechSynthesis.cancel()
  });
}

async function getSelectionFromTab(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const sel = window.getSelection ? window.getSelection().toString() : "";
      return (sel || "").trim();
    }
  });
  return results && results[0] ? results[0].result || "" : "";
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
        justification: "Metni sesli okumak için"
      });
    } catch (err) {
      const msg = String((err && err.message) || err);
      if (!/single offscreen|already exists/i.test(msg)) throw err;
    }
  })();

  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

async function speakText(text, overrides = {}) {
  const clean = String(text || "").trim();
  if (!clean) return { ok: false, error: "Metin boş." };

  const settings = { ...(await getSettings()), ...(overrides || {}) };
  const speechId = makeSpeechId();

  // 1) Tercih edilen yol: offscreen belgesi (popup kapansa da okuma sürer)
  if (chrome.offscreen && chrome.offscreen.createDocument) {
    try {
      await ensureOffscreen();
      const response = await chrome.runtime.sendMessage({
        target: "offscreen",
        type: "SPEAK",
        id: speechId,
        text: clean,
        settings
      });
      if (response && response.ok) return { ok: true, mode: "offscreen", id: speechId };
      throw new Error((response && response.error) || "Offscreen okuma başarısız.");
    } catch (err) {
      console.warn("Offscreen okuma başarısız, sekmeye geçiliyor:", err);
      try {
        if (chrome.offscreen.closeDocument) await chrome.offscreen.closeDocument();
      } catch (_) {}
    }
  }

  // 2) Yedek: aktif sekmeye enjekte et
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      await speakInTab(tab.id, clean, settings, speechId);
      return { ok: true, mode: "tab", id: speechId };
    }
  } catch (err) {
    console.warn("Sekmede okuma başarısız:", err);
  }

  return { ok: false, error: "Sesli okuma başlatılamadı. Bu sayfada izin olmayabilir." };
}

async function stopSpeakingEverywhere() {
  if (chrome.offscreen) {
    try {
      await chrome.runtime.sendMessage({ target: "offscreen", type: "STOP" });
    } catch (_) {
      // Offscreen belgesi yoksa mesaj reddedilir; sorun değil
    }
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) await stopInTab(tab.id);
  } catch (_) {}
}

/* ---------- Çevir ve oku akışı ---------- */
async function translateAndSpeakSelection(tab, fallbackText = "") {
  if (!tab || !tab.id) return;

  const settings = await getSettings();
  if (!settings.enabled) {
    await showToast(tab.id, "Eklenti kapalı. Açmak için eklenti simgesine tıklayın.", true);
    return;
  }

  try {
    let selectedText = "";
    try {
      selectedText = await getSelectionFromTab(tab.id);
    } catch (_) {}
    if (!selectedText && fallbackText) selectedText = String(fallbackText).trim();
    if (!selectedText) {
      await showToast(tab.id, "Önce sayfada bir metin seçin.", true);
      return;
    }

    await showToast(tab.id, "Çevriliyor...");
    const translated = await translateText(selectedText, settings.sourceLang, settings.targetLang);
    if (!translated) {
      await showToast(tab.id, "Çeviri boş döndü.", true);
      return;
    }

    const result = await speakText(translated, settings);
    if (!result.ok) throw new Error(result.error || "Ses başlatılamadı.");
  } catch (error) {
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
    const local = await chrome.storage.local.get(null);
    let sync = {};
    try {
      sync = await chrome.storage.sync.get(null);
    } catch (_) {}

    // Eski sürümlerde sync'te tutulan ayarları local'e taşı
    const merged = {};
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      if (local[k] !== undefined) merged[k] = local[k];
      else if (sync && sync[k] !== undefined) merged[k] = sync[k];
      else merged[k] = v;
    }
    await chrome.storage.local.set(merged);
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
  if (!tab || !tab.id) return;
  if (info.menuItemId === "stopSpeaking") {
    await stopSpeakingEverywhere();
    return;
  }
  if (info.menuItemId === "translateAndSpeak") {
    await translateAndSpeakSelection(tab, info.selectionText || "");
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (command === "stop-speaking") {
    await stopSpeakingEverywhere();
    return;
  }
  if (command === "translate-and-speak" && tab && tab.id) {
    await translateAndSpeakSelection(tab);
  }
});

/* ---------- Mesajlar ---------- */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;

  // Okuma bitince popup'a haber ver
  if (message.type === "SPEECH_FINISHED") {
    try {
      const p = chrome.runtime.sendMessage({
        target: "popup",
        type: "SPEECH_FINISHED",
        id: message.id || null
      });
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}
    sendResponse({ ok: true });
    return false;
  }

  if (message.target && message.target !== "background") return false;

  (async () => {
    try {
      if (message.type === "GET_SETTINGS") {
        sendResponse({ ok: true, settings: await getSettings() });
        return;
      }

      if (message.type === "SAVE_SETTINGS") {
        const next = { ...DEFAULT_SETTINGS, ...(message.settings || {}) };
        await chrome.storage.local.set(next);
        sendResponse({ ok: true, settings: next });
        return;
      }

      if (message.type === "TRANSLATE_TEXT") {
        const settings = await getSettings();
        const sourceLang = message.sourceLang || settings.sourceLang;
        const targetLang = message.targetLang || settings.targetLang;
        const translated = await translateText(message.text || "", sourceLang, targetLang);
        sendResponse({ ok: true, translated });
        return;
      }

      if (message.type === "SPEAK_TEXT") {
        const result = await speakText(message.text || "", message.settings || {});
        sendResponse(result);
        return;
      }

      if (message.type === "STOP_SPEAKING") {
        await stopSpeakingEverywhere();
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

      // Eski sürümlerle uyumluluk
      if (message.type === "SPEAK_IN_ACTIVE_TAB") {
        const result = await speakText(message.text || "", message.settings || {});
        sendResponse(result);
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
