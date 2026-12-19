/* SULU - gizli seslendirme belgesi (shared.js önce yüklenir) */

let activeSession = null;
let sessionSeq = 0;

function getSynth() {
  return (typeof window !== "undefined" && window.speechSynthesis) ? window.speechSynthesis : null;
}

function isActive(session) {
  return !!session &&
    activeSession === session &&
    session.seq === sessionSeq &&
    !session.cancelled &&
    !session.finished;
}

function clearTimer(session) {
  if (session && session.timer) {
    clearTimeout(session.timer);
    session.timer = null;
  }
}

function cancelAllSessions() {
  sessionSeq += 1;
  if (activeSession) {
    activeSession.cancelled = true;
    activeSession.finished = true;
    clearTimer(activeSession);
    activeSession = null;
  }
  const synth = getSynth();
  if (synth) {
    try { synth.cancel(); } catch (_) {}
  }
}

function cancelSessionById(id) {
  if (!id) {
    cancelAllSessions();
    return;
  }
  if (activeSession && activeSession.id === id) cancelAllSessions();
}

function notifyFinished(id) {
  try {
    const p = chrome.runtime.sendMessage({ target: "background", type: "SPEECH_FINISHED", id });
    if (p && p.catch) p.catch(() => {});
  } catch (_) {}
}

function getVoicesReady(synth, session) {
  return new Promise((resolve) => {
    let immediate = [];
    try { immediate = synth.getVoices() || []; } catch (_) {}
    if (immediate.length > 0) {
      resolve(immediate);
      return;
    }

    let settled = false;
    let timer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try { synth.removeEventListener("voiceschanged", finish); } catch (_) {
        if (synth.onvoiceschanged === finish) synth.onvoiceschanged = null;
      }
      let voices = [];
      try { voices = synth.getVoices() || []; } catch (_) {}
      resolve(voices);
    };

    try {
      if (synth.addEventListener) synth.addEventListener("voiceschanged", finish);
      else synth.onvoiceschanged = finish;
    } catch (_) {
      synth.onvoiceschanged = finish;
    }
    timer = setTimeout(finish, 1500);
    if (!isActive(session)) finish();
  });
}

function finishSession(session) {
  if (!session || session.finished) return;
  session.finished = true;
  clearTimer(session);
  if (activeSession === session) activeSession = null;
  notifyFinished(session.id);
}

function queueNextChunk(session) {
  if (!isActive(session)) return;
  if (session.index >= session.chunks.length) {
    finishSession(session);
    return;
  }

  const synth = session.synth;
  const chunk = session.chunks[session.index];
  let utterance;
  try {
    utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = (session.voice && session.voice.lang) || session.opts.targetLang;
    if (session.voice) utterance.voice = session.voice;
    utterance.rate = session.opts.rate;
    utterance.pitch = session.opts.pitch;
    utterance.volume = session.opts.volume;
  } catch (_) {
    finishSession(session);
    return;
  }

  let settled = false;
  const settle = (ok) => {
    if (settled) return;
    settled = true;
    clearTimer(session);
    if (!isActive(session)) return;
    if (ok) {
      session.index += 1;
      queueNextChunk(session);
    } else {
      finishSession(session);
    }
  };

  utterance.onend = () => settle(true);
  utterance.onerror = () => settle(false);

  const timeoutMs = Math.min(120000, Math.max(15000, 10000 + (chunk.length * 300) / Math.max(0.5, session.opts.rate)));
  session.timer = setTimeout(() => {
    if (!isActive(session)) return;
    try { synth.cancel(); } catch (_) {}
    finishSession(session);
  }, timeoutMs);

  try {
    synth.speak(utterance);
  } catch (err) {
    if (session.index === 0) {
      session.cancelled = true;
      session.finished = true;
      clearTimer(session);
      if (activeSession === session) activeSession = null;
      throw err;
    }
    finishSession(session);
  }
}

async function startSpeak(rawText, rawChunks, rawSettings, rawId) {
  const synth = getSynth();
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    throw new Error("Seslendirme desteklenmiyor.");
  }

  const opts = sanitizeSettings(rawSettings, DEFAULT_SETTINGS);
  const id = typeof rawId === "string" ? rawId.slice(0, 128) : "";
  let chunks = [];
  if (Array.isArray(rawChunks)) {
    for (let i = 0; i < rawChunks.length && chunks.length < 400; i++) {
      if (typeof rawChunks[i] === "string") {
        const part = cleanSpeechText(rawChunks[i], 500);
        if (part) chunks.push(part);
      }
    }
  }
  if (!chunks.length) {
    const clean = cleanSpeechText(rawText, MAX_SPEECH_LENGTH);
    if (!clean) throw new Error("Metin boş.");
    chunks = splitSpeechChunks(clean);
  }
  if (!chunks.length) throw new Error("Metin boş.");

  sessionSeq += 1;
  if (activeSession) {
    activeSession.cancelled = true;
    activeSession.finished = true;
    clearTimer(activeSession);
    activeSession = null;
  }
  try { synth.cancel(); } catch (_) {}

  const session = {
    seq: sessionSeq,
    id,
    synth,
    opts,
    chunks,
    index: 0,
    voice: null,
    cancelled: false,
    finished: false,
    timer: null
  };
  activeSession = session;

  const voices = await getVoicesReady(synth, session);
  if (!isActive(session)) {
    // Bu istek, daha yeni bir okuma veya durdurma ile iptal edildi.
    // Hata döndürmek yedek sekmeye yanlışlıkla geçişe yol açabileceği için başarı dön.
    return;
  }

  session.voice = pickBestVoice(voices, opts);
  queueNextChunk(session);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== "offscreen") return false;

  if (message.type === "SPEAK") {
    startSpeak(message.text, message.chunks, message.settings, message.id)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message ? err.message : err) }));
    return true;
  }

  if (message.type === "STOP") {
    if (typeof message.id === "string" && message.id) cancelSessionById(message.id);
    else cancelAllSessions();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
