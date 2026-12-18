const DEFAULTS = {
  targetLang: "tr",
  rate: 1.0,
  pitch: 1.0,
  volume: 1.0,
  voiceURI: "",
  voiceLang: "tr"
};

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function pickVoice(voices, opts) {
  const target = String(opts.targetLang || "tr").toLowerCase();

  if (opts.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === opts.voiceURI || v.name === opts.voiceURI);
    if (exact) return exact;
  }

  const lang = String(opts.voiceLang || target).toLowerCase();
  const langMatches = voices.filter((v) => (v.lang || "").toLowerCase().startsWith(lang));
  if (langMatches.length > 0) {
    return langMatches.find((v) => v.localService) || langMatches[0];
  }

  const targetMatches = voices.filter((v) => (v.lang || "").toLowerCase().startsWith(target));
  if (targetMatches.length > 0) {
    return targetMatches.find((v) => v.localService) || targetMatches[0];
  }

  return null;
}

function getVoicesReady() {
  return new Promise((resolve) => {
    const immediate = window.speechSynthesis.getVoices();
    if (immediate && immediate.length > 0) {
      resolve(immediate);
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
    setTimeout(finish, 1500);
  });
}

function notifyFinished(id) {
  try {
    const p = chrome.runtime.sendMessage({ target: "background", type: "SPEECH_FINISHED", id });
    if (p && p.catch) p.catch(() => {});
  } catch (_) {}
}

async function startSpeak(text, rawSettings, id) {
  const opts = { ...DEFAULTS, ...(rawSettings || {}) };
  const clean = String(text || "").trim();
  if (!clean) throw new Error("Metin boş.");

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = opts.targetLang || "tr";
  utterance.rate = clampNumber(opts.rate, 0.1, 10, 1);
  utterance.pitch = clampNumber(opts.pitch, 0, 2, 1);
  utterance.volume = clampNumber(opts.volume, 0, 1, 1);

  const voices = await getVoicesReady();
  const chosen = pickVoice(voices, opts);
  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang || utterance.lang;
  }

  utterance.onend = () => notifyFinished(id);
  utterance.onerror = () => notifyFinished(id);

  window.speechSynthesis.speak(utterance);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== "offscreen") return false;

  if (message.type === "SPEAK") {
    startSpeak(message.text, message.settings, message.id)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message ? err.message : err) }));
    return true;
  }

  if (message.type === "STOP") {
    window.speechSynthesis.cancel();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
