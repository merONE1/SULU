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

const LANG_NAMES = {
  tr: "Türkçe",
  en: "İngilizce",
  de: "Almanca",
  fr: "Fransızca",
  es: "İspanyolca",
  it: "İtalyanca",
  ru: "Rusça",
  ar: "Arapça",
  ja: "Japonca",
  ko: "Korece",
  zh: "Çince",
  pt: "Portekizce",
  nl: "Flemenkçe",
  pl: "Lehçe",
  el: "Yunanca",
  hi: "Hintçe"
};

async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored };
}

function chunkText(text, maxLen = 1400) {
  const chunks = [];
  let remaining = text.trim();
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

async function translateText(text, sourceLang, targetLang) {
  const chunks = chunkText(text);
  const results = [];
  for (const chunk of chunks) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(chunk)}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Çeviri isteği başarısız (${response.status})`);
    }
    const data = await response.json();
    const translated = (data[0] || []).map((item) => item[0]).join("");
    results.push(translated);
  }
  return results.join(" ");
}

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
    // Sayfada script çalıştırılamıyorsa (chrome:// vb.) sessizce geç
  }
}

async function speakInTab(tabId, text, settings) {
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [text, settings],
    func: async (textToSpeak, opts) => {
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

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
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

async function translateAndSpeakSelection(tab, fallbackText = "") {
  if (!tab || !tab.id) return;
  const settings = await getSettings();
  if (!settings.enabled) {
    await showToast(tab.id, "Eklenti kapalı. Açmak için eklenti simgesine tıklayın.", true);
    return;
  }
  try {
    let selectedText = await getSelectionFromTab(tab.id);
    if (!selectedText && fallbackText) {
      selectedText = fallbackText.trim();
    }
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
    await speakInTab(tab.id, translated, settings);
  } catch (error) {
    console.error("Çeviri/okuma hatası:", error);
    await showToast(tab.id, "Hata: " + (error && error.message ? error.message : "İşlem başarısız."), true);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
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

  const existing = await chrome.storage.sync.get(null);
  const toSet = {};
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    if (existing[k] === undefined) toSet[k] = v;
  }
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.sync.set(toSet);
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || !tab.id) return;
  if (info.menuItemId === "stopSpeaking") {
    await stopInTab(tab.id);
    return;
  }
  if (info.menuItemId === "translateAndSpeak") {
    await translateAndSpeakSelection(tab, info.selectionText || "");
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  if (command === "stop-speaking") {
    await stopInTab(tab.id);
    return;
  }
  if (command === "translate-and-speak") {
    await translateAndSpeakSelection(tab);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (message.type === "GET_SETTINGS") {
        sendResponse({ ok: true, settings: await getSettings() });
        return;
      }
      if (message.type === "SAVE_SETTINGS") {
        const next = { ...DEFAULT_SETTINGS, ...(message.settings || {}) };
        await chrome.storage.sync.set(next);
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
      if (message.type === "SPEAK_IN_ACTIVE_TAB") {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.id) {
          sendResponse({ ok: false, error: "Aktif sekme bulunamadı." });
          return;
        }
        const settings = await getSettings();
        await speakInTab(tab.id, message.text || "", { ...settings, ...(message.settings || {}) });
        sendResponse({ ok: true });
        return;
      }
      if (message.type === "STOP_IN_ACTIVE_TAB") {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.id) {
          sendResponse({ ok: false, error: "Aktif sekme bulunamadı." });
          return;
        }
        await stopInTab(tab.id);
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
      sendResponse({ ok: false, error: "Bilinmeyen istek." });
    } catch (error) {
      console.error("Mesaj işleme hatası:", error);
      sendResponse({ ok: false, error: error && error.message ? error.message : String(error) });
    }
  })();
  return true;
});
