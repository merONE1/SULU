/* SULU popup mantığı (shared.js önce yüklenir) */

const FEMALE_HINTS = [
  "female", "kadın", "kadin", "woman", "girl", "zira", "jenny", "aria", "sara", "sarah",
  "emma", "emel", "elif", "aylin", "filiz", "seda", "selin", "yelda", "hazel", "susan",
  "linda", "mary", "helena", "sabina", "kalina", "paulina", "ewa",
  "zehra", "asli", "aslı", "gül", "gul", "derya", "ceren", "melis", "irem",
  "lucia", "carmen", "laura", "anna", "elena", "sofia", "amelie", "marie", "hanna",
  "katja", "monika", "natalie", "victoria", "natasha", "irina", "svetlana",
  "sibel", "tuba", "eda", "oya", "nihal", "nazan", "serap", "tulay", "tülay"
];

const MALE_HINTS = [
  "male", "erkek", "man", "boy", "david", "mark", "george", "ahmet", "mehmet", "cem",
  "mert", "tolga", "mustafa", "ali", "john", "james", "guy", "ryan", "brandon",
  "christopher", "eric", "liam", "stefan", "pablo", "jorge", "juan", "carlos", "diego",
  "luca", "paolo", "marco", "hans", "jan", "pavel", "sergey", "ivan", "boris", "arthur",
  "kaan", "burak", "arda", "emre", "can", "onur", "deniz", "levent", "murat", "orhan",
  "serkan", "umit", "ümit", "volkan"
];

let settings = { ...DEFAULT_SETTINGS };
let voices = [];
let dragging = false;
let lastPointerAngle = null;
let speaking = false;
let speechTimer = null;
let activeSpeechId = null;
let localSpeechActive = false;
let actionSeq = 0;
const recentlyFinished = new Set();
let sourcePicker = null;
let targetPicker = null;
const SPEECH_TIMEOUT_MIN_MS = 5 * 60 * 1000;
const SPEECH_TIMEOUT_MAX_MS = 30 * 60 * 1000;

const els = {
  app: document.querySelector(".app"),
  statusPill: document.getElementById("statusPill"),
  enabledToggle: document.getElementById("enabledToggle"),
  volumeKnob: document.getElementById("volumeKnob"),
  knobArc: document.getElementById("knobArc"),
  knobIndicator: document.getElementById("knobIndicator"),
  knobTicks: document.getElementById("knobTicks"),
  volumeValue: document.getElementById("volumeValue"),
  voiceSelect: document.getElementById("voiceSelect"),
  voiceMeta: document.getElementById("voiceMeta"),
  sourceLangPicker: document.getElementById("sourceLangPicker"),
  targetLangPicker: document.getElementById("targetLangPicker"),
  rateRange: document.getElementById("rateRange"),
  rateValue: document.getElementById("rateValue"),
  sourceText: document.getElementById("sourceText"),
  translatedText: document.getElementById("translatedText"),
  grabSelectionBtn: document.getElementById("grabSelectionBtn"),
  translateSpeakBtn: document.getElementById("translateSpeakBtn"),
  stopBtn: document.getElementById("stopBtn")
};

/* ---------- Yardımcılar ---------- */
function setStatus(text, mode = "") {
  els.statusPill.textContent = text;
  els.statusPill.className = "header-pill" + (mode ? " " + mode : "");
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function sendMessage(payload, timeoutMs = 30000) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(res);
    };
    timer = setTimeout(() => {
      finish({ ok: false, code: "TIMEOUT", error: "İşlem zaman aşımına uğradı." });
    }, timeoutMs);
    try {
      chrome.runtime.sendMessage(payload, (response) => {
        if (chrome.runtime.lastError) {
          finish({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        finish(response || { ok: false, error: "Yanıt alınamadı." });
      });
    } catch (err) {
      finish({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  });
}

function normalizeText(value) {
  return String(value || "")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u");
}

function guessGender(name) {
  const n = String(name || "").toLowerCase();
  if (FEMALE_HINTS.some((h) => n.includes(h))) return "Kadın";
  if (MALE_HINTS.some((h) => n.includes(h))) return "Erkek";
  return "";
}

function voiceLabel(voice) {
  const gender = guessGender(voice.name);
  const lang = voice.lang || "";
  const parts = [voice.name];
  const meta = [];
  if (gender) meta.push(gender);
  if (lang) meta.push(lang);
  if (voice.localService) meta.push("Yerel");
  if (meta.length) parts.push(`(${meta.join(" · ")})`);
  return parts.join(" ");
}

/* ---------- Ses listesi ---------- */
function populateVoices() {
  voices = window.speechSynthesis.getVoices() || [];
  const current = settings.voiceURI;
  els.voiceSelect.innerHTML = "";

  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "Otomatik (dile göre en uygun)";
  els.voiceSelect.appendChild(defaultOpt);

  const target = (settings.targetLang || "tr").toLowerCase();
  const sorted = [...voices].sort((a, b) => {
    const aLang = (a.lang || "").toLowerCase();
    const bLang = (b.lang || "").toLowerCase();
    const aMatch = aLang.startsWith(target) ? 0 : aLang.startsWith("tr") ? 1 : 2;
    const bMatch = bLang.startsWith(target) ? 0 : bLang.startsWith("tr") ? 1 : 2;
    if (aMatch !== bMatch) return aMatch - bMatch;
    return (a.name || "").localeCompare(b.name || "", "tr");
  });

  for (const voice of sorted) {
    const opt = document.createElement("option");
    opt.value = voice.voiceURI;
    opt.textContent = voiceLabel(voice);
    opt.dataset.lang = voice.lang || "";
    opt.dataset.name = voice.name || "";
    els.voiceSelect.appendChild(opt);
  }

  const has = Array.from(els.voiceSelect.options).some((o) => o.value === current);
  els.voiceSelect.value = has ? current : "";

  if (voices.length === 0) {
    els.voiceMeta.textContent = "Sesler yüklenemedi. Sistem sesleri için tarayıcıyı kontrol edin.";
  } else {
    const trCount = voices.filter((v) => (v.lang || "").toLowerCase().startsWith("tr")).length;
    els.voiceMeta.textContent = `${voices.length} ses bulundu${trCount ? ` · ${trCount} Türkçe` : ""}. Cinsiyet etiketi isme göre tahmin edilir.`;
  }
}

function waitForVoices() {
  populateVoices();
  if (voices.length > 0) return;
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    populateVoices();
    if (voices.length > 0 || tries > 10) clearInterval(timer);
  }, 200);
  window.speechSynthesis.onvoiceschanged = () => {
    populateVoices();
  };
}

/* ---------- Dil seçici (aranabilir) ---------- */
function createLangPicker(container, { includeAuto = false, onChange } = {}) {
  const trigger = container.querySelector(".lang-trigger");
  const label = container.querySelector(".lang-trigger-label");
  const menu = container.querySelector(".lang-menu");
  const search = container.querySelector(".lang-search-input");
  const list = container.querySelector(".lang-list");

  const pool = LANGUAGES.filter((l) => includeAuto || !l.auto);

  let value = pool[0].code;
  let activeIndex = 0;
  let filtered = pool;

  function renderList(query = "") {
    const q = normalizeText(query);
    filtered = pool.filter((l) => {
      if (!q) return true;
      const hay = normalizeText(`${l.name} ${l.alias || ""} ${l.code}`);
      return hay.includes(q);
    });

    list.innerHTML = "";

    if (filtered.length === 0) {
      const empty = document.createElement("li");
      empty.className = "lang-empty";
      empty.textContent = "Dil bulunamadı";
      list.appendChild(empty);
      activeIndex = -1;
      return;
    }

    filtered.forEach((l, idx) => {
      const li = document.createElement("li");
      li.className = "lang-item";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", l.code === value ? "true" : "false");
      li.dataset.code = l.code;
      li.dataset.index = String(idx);
      if (l.code === value) li.classList.add("selected");

      const name = document.createElement("span");
      name.className = "lang-name";
      name.textContent = l.name;

      const code = document.createElement("span");
      code.className = "lang-code";
      code.textContent = l.auto ? "AUTO" : l.code.toUpperCase();

      li.appendChild(name);
      li.appendChild(code);
      li.addEventListener("click", () => select(l.code));
      list.appendChild(li);
    });

    activeIndex = Math.max(0, filtered.findIndex((l) => l.code === value));
    updateActive();
  }

  function updateActive() {
    const nodes = list.querySelectorAll(".lang-item");
    nodes.forEach((node, idx) => {
      node.classList.toggle("active", idx === activeIndex);
    });
    const active = nodes[activeIndex];
    if (active && active.scrollIntoView) {
      active.scrollIntoView({ block: "nearest" });
    }
  }

  function setValue(code, notify = false) {
    const lang = pool.find((l) => l.code === code) || pool[0];
    value = lang.code;
    label.textContent = lang.name;
    trigger.title = lang.name;
    if (!menu.hidden) renderList(search.value);
    if (notify && onChange) onChange(value);
    return value;
  }

  function select(code) {
    setValue(code, true);
    close();
    trigger.focus();
  }

  function positionMenu() {
    const rect = trigger.getBoundingClientRect();
    const width = Math.max(rect.width, 210);
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - width - margin);
    const left = Math.max(margin, Math.min(rect.left, maxLeft));
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const openUp = spaceBelow < 240 && rect.top > spaceBelow;

    menu.style.width = `${width}px`;
    menu.style.left = `${left}px`;
    if (openUp) {
      menu.style.top = "auto";
      menu.style.bottom = `${Math.max(margin, window.innerHeight - rect.top + 6)}px`;
    } else {
      menu.style.bottom = "auto";
      menu.style.top = `${rect.bottom + 6}px`;
    }
  }

  function open() {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    container.classList.add("open");
    search.value = "";
    renderList("");
    positionMenu();
    setTimeout(() => search.focus(), 0);
  }

  function close() {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    container.classList.remove("open");
  }

  function toggle() {
    if (menu.hidden) open();
    else close();
  }

  trigger.addEventListener("click", () => {
    toggle();
  });

  trigger.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      open();
    }
  });

  search.addEventListener("input", () => {
    renderList(search.value);
    activeIndex = filtered.length > 0 ? 0 : -1;
    updateActive();
  });

  search.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length === 0) return;
      activeIndex = (activeIndex + 1) % filtered.length;
      updateActive();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length === 0) return;
      activeIndex = (activeIndex - 1 + filtered.length) % filtered.length;
      updateActive();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0 && filtered[activeIndex]) select(filtered[activeIndex].code);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
      trigger.focus();
    }
  });

  document.addEventListener("click", (e) => {
    if (!container.contains(e.target)) close();
  });

  window.addEventListener("resize", () => {
    if (!menu.hidden) positionMenu();
  });

  setValue(pool[0].code, false);

  return { setValue, getValue: () => value, open, close, element: container };
}

/* ---------- Ses seviyesi tekerleği ---------- */
const ARC_CIRCUMFERENCE = 2 * Math.PI * 88;
const ARC_GAP = ARC_CIRCUMFERENCE * 0.25;
const ARC_VISIBLE = ARC_CIRCUMFERENCE - ARC_GAP;
const MIN_ANGLE = -135;
const MAX_ANGLE = 135;

function volumeToAngle(volume) {
  return MIN_ANGLE + (clamp(volume, 0, 100) / 100) * (MAX_ANGLE - MIN_ANGLE);
}

function angleToVolume(angle) {
  const clamped = clamp(angle, MIN_ANGLE, MAX_ANGLE);
  return Math.round(((clamped - MIN_ANGLE) / (MAX_ANGLE - MIN_ANGLE)) * 100);
}

function renderKnob(volume) {
  const v = clamp(Math.round(volume), 0, 100);
  const angle = volumeToAngle(v);
  els.knobIndicator.style.transform = `rotate(${angle}deg)`;
  els.volumeValue.textContent = String(v);
  els.volumeKnob.setAttribute("aria-valuenow", String(v));

  const progress = v / 100;
  const offset = ARC_VISIBLE * (1 - progress);
  els.knobArc.style.strokeDashoffset = String(offset);

  renderTicks(v);
}

let ticksBuilt = false;
function renderTicks(volume) {
  if (!ticksBuilt) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i <= 20; i++) {
      const a = MIN_ANGLE + (i / 20) * (MAX_ANGLE - MIN_ANGLE);
      const rad = ((a - 90) * Math.PI) / 180;
      const inner = 76;
      const outer = i % 5 === 0 ? 84 : 81;
      const x1 = 100 + Math.cos(rad) * inner;
      const y1 = 100 + Math.sin(rad) * inner;
      const x2 = 100 + Math.cos(rad) * outer;
      const y2 = 100 + Math.sin(rad) * outer;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", x1.toFixed(2));
      line.setAttribute("y1", y1.toFixed(2));
      line.setAttribute("x2", x2.toFixed(2));
      line.setAttribute("y2", y2.toFixed(2));
      line.dataset.index = String(i);
      frag.appendChild(line);
    }
    els.knobTicks.innerHTML = "";
    els.knobTicks.appendChild(frag);
    ticksBuilt = true;
  }
  const activeIndex = Math.round((volume / 100) * 20);
  els.knobTicks.querySelectorAll("line").forEach((line) => {
    const idx = Number(line.dataset.index);
    line.classList.toggle("active", idx <= activeIndex);
  });
}

function setVolume(volume, save = true) {
  settings.volume = clamp(Math.round(volume), 0, 100) / 100;
  renderKnob(settings.volume * 100);
  if (save) persistSettings();
}

function pointerAngle(event) {
  const rect = els.volumeKnob.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = event.clientX - cx;
  const dy = event.clientY - cy;
  return (Math.atan2(dx, -dy) * 180) / Math.PI;
}

function onPointerDown(event) {
  dragging = true;
  try { els.volumeKnob.setPointerCapture(event.pointerId); } catch (_) {}
  lastPointerAngle = pointerAngle(event);
  const a = lastPointerAngle;
  if (a >= MIN_ANGLE && a <= MAX_ANGLE) {
    setVolume(angleToVolume(a));
  }
}

function onPointerMove(event) {
  if (!dragging) return;
  const a = pointerAngle(event);
  if (a < MIN_ANGLE - 20 || a > MAX_ANGLE + 20) {
    lastPointerAngle = a;
    return;
  }
  setVolume(angleToVolume(clamp(a, MIN_ANGLE, MAX_ANGLE)));
  lastPointerAngle = a;
}

function onPointerUp(event) {
  dragging = false;
  try { els.volumeKnob.releasePointerCapture(event.pointerId); } catch (_) {}
}

function onKnobWheel(event) {
  event.preventDefault();
  const delta = event.deltaY < 0 ? 2 : -2;
  setVolume(settings.volume * 100 + delta);
}

function onKnobKeydown(event) {
  let delta = 0;
  if (event.key === "ArrowRight" || event.key === "ArrowUp") delta = 2;
  if (event.key === "ArrowLeft" || event.key === "ArrowDown") delta = -2;
  if (event.key === "Home") { setVolume(0); event.preventDefault(); return; }
  if (event.key === "End") { setVolume(100); event.preventDefault(); return; }
  if (delta !== 0) {
    event.preventDefault();
    setVolume(settings.volume * 100 + delta);
  }
}

/* ---------- Ayarlar ---------- */
function readSettingsFromUI() {
  settings.enabled = Boolean(els.enabledToggle.checked);
  settings.rate = clampNumber(els.rateRange.value, MIN_RATE, MAX_RATE, settings.rate);
  const selected = els.voiceSelect.options[els.voiceSelect.selectedIndex];
  settings.voiceURI = selected ? selected.value : "";
  settings.voiceLang = selected && selected.dataset && selected.dataset.lang
    ? selected.dataset.lang
    : settings.targetLang;
  settings = sanitizeSettings(settings, DEFAULT_SETTINGS);
}

async function loadSettings() {
  let loaded = null;
  const res = await sendMessage({ type: "GET_SETTINGS" }, 8000);
  if (res && res.ok && res.settings) {
    loaded = res.settings;
  } else {
    try {
      loaded = await chrome.storage.local.get(SETTINGS_KEYS);
    } catch (_) {
      loaded = null;
    }
  }
  settings = sanitizeSettings(loaded, DEFAULT_SETTINGS);
  applySettingsToUI();
}

function applySettingsToUI() {
  settings = sanitizeSettings(settings, DEFAULT_SETTINGS);
  els.enabledToggle.checked = settings.enabled !== false;
  sourcePicker.setValue(settings.sourceLang || "auto");
  settings.sourceLang = sourcePicker.getValue();
  targetPicker.setValue(settings.targetLang || "tr");
  settings.targetLang = targetPicker.getValue();
  els.rateRange.value = String(settings.rate ?? 1.0);
  syncRateUI();
  renderKnob((settings.volume ?? 1) * 100);
  syncEnabledUI();
}

function syncEnabledUI() {
  const on = settings.enabled !== false;
  els.app.classList.toggle("is-disabled", !on);
  els.enabledToggle.checked = on;
  els.grabSelectionBtn.disabled = !on;
  els.translateSpeakBtn.disabled = !on || speaking;
  if (!on) setStatus("Kapalı");
  else if (!speaking) setStatus("Hazır");
}

function syncRateUI() {
  const rate = parseFloat(els.rateRange.value);
  els.rateValue.textContent = (Number.isFinite(rate) ? rate : 1).toFixed(1) + "x";
  const min = parseFloat(els.rateRange.min);
  const max = parseFloat(els.rateRange.max);
  const pct = ((rate - min) / (max - min)) * 100;
  els.rateRange.style.setProperty("--rate-pct", pct + "%");
}

let saveTimer = null;
let saveDirty = false;
let saveChain = Promise.resolve();

function persistSettings() {
  saveDirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushSettings();
  }, 250);
}

function flushSettings() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!saveDirty) return saveChain;
  saveDirty = false;
  const payload = sanitizeSettings(settings, DEFAULT_SETTINGS);
  saveChain = saveChain.then(async () => {
    const res = await sendMessage({ type: "SAVE_SETTINGS", settings: payload }, 8000);
    if (!res || !res.ok) {
      saveDirty = true;
      if (speaking) setStatus("Ayarlar kaydedilemedi", "error");
    }
  }).catch(() => {
    saveDirty = true;
  });
  return saveChain;
}

/* ---------- Eylemler ---------- */
function getActiveText() {
  return (els.sourceText.value || "").trim();
}

function showTranslated(text) {
  const t = (text || "").trim();
  els.translatedText.textContent = t || "Çeviri burada görünecek.";
  els.translatedText.classList.toggle("placeholder", !t);
}

function speechWatchdogMs(length, rate) {
  const chars = Math.max(0, Number(length) || 0);
  const speed = Math.max(MIN_RATE, Number(rate) || 1);
  const estimated = 15000 + (chars * 400) / speed;
  return Math.min(SPEECH_TIMEOUT_MAX_MS, Math.max(SPEECH_TIMEOUT_MIN_MS, Math.ceil(estimated)));
}

function setSpeaking(value, watchdogMs) {
  speaking = Boolean(value);
  clearTimeout(speechTimer);
  speechTimer = null;
  if (speaking) {
    els.translateSpeakBtn.disabled = true;
    setStatus("Okunuyor...", "busy");
    const ms = Math.min(
      SPEECH_TIMEOUT_MAX_MS,
      Math.max(SPEECH_TIMEOUT_MIN_MS, Number(watchdogMs) || SPEECH_TIMEOUT_MIN_MS)
    );
    speechTimer = setTimeout(() => {
      speechTimer = null;
      if (!speaking) return;
      cancelLocalSpeech();
      const pendingId = activeSpeechId;
      activeSpeechId = null;
      setSpeaking(false);
      setStatus("Okuma zaman aşımına uğradı", "error");
      const payload = { type: "STOP_SPEAKING" };
      if (pendingId) payload.speechId = pendingId;
      sendMessage(payload, 8000);
    }, ms);
  } else {
    els.translateSpeakBtn.disabled = settings.enabled === false;
  }
}

let localSpeechToken = 0;
let localSpeechCancel = null;

function cancelLocalSpeech() {
  localSpeechToken += 1;
  const cancel = localSpeechCancel;
  localSpeechCancel = null;
  localSpeechActive = false;
  if (cancel) {
    try { cancel(); } catch (_) {}
  }
  try {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  } catch (_) {}
}

function getLocalVoicesReady() {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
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
      try { synth.removeEventListener("voiceschanged", finish); } catch (_) {}
      let voicesNow = [];
      try { voicesNow = synth.getVoices() || []; } catch (_) {}
      resolve(voicesNow);
    };
    try {
      if (synth.addEventListener) synth.addEventListener("voiceschanged", finish);
      else synth.onvoiceschanged = finish;
    } catch (_) {
      synth.onvoiceschanged = finish;
    }
    timer = setTimeout(finish, 1200);
  });
}

function speakLocalChunk(chunk, opts, voice, token, timeoutMs) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    let settled = false;
    let timer = null;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(ok);
    };
    try {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = (voice && voice.lang) || opts.targetLang || "tr";
      if (voice) utterance.voice = voice;
      utterance.rate = opts.rate;
      utterance.pitch = opts.pitch;
      utterance.volume = opts.volume;
      utterance.onend = () => done(true);
      utterance.onerror = () => done(false);
      localSpeechCancel = () => {
        try { synth.cancel(); } catch (_) {}
        done(false);
      };
      timer = setTimeout(() => {
        if (token !== localSpeechToken) {
          done(false);
          return;
        }
        try { synth.cancel(); } catch (_) {}
        done(false);
      }, timeoutMs);
      synth.speak(utterance);
    } catch (_) {
      done(false);
    }
  });
}

async function startLocalSpeech(text, speechSettings) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    return { ok: false, error: "Seslendirme desteklenmiyor." };
  }
  const clean = cleanSpeechText(text, MAX_SPEECH_LENGTH);
  const chunks = splitSpeechChunks(clean);
  if (!chunks.length) return { ok: false, error: "Metin boş." };

  const opts = sanitizeSettings(speechSettings, DEFAULT_SETTINGS);
  const token = ++localSpeechToken;
  const synth = window.speechSynthesis;
  localSpeechActive = true;
  try { synth.cancel(); } catch (_) {}
  setSpeaking(true, speechWatchdogMs(clean.length, opts.rate));

  try {
    const voiceList = await getLocalVoicesReady();
    if (token !== localSpeechToken) return { ok: false, cancelled: true };
    const voice = pickBestVoice(voiceList, opts);
    for (const chunk of chunks) {
      if (token !== localSpeechToken) return { ok: false, cancelled: true };
      const timeoutMs = Math.min(120000, Math.max(15000, 10000 + (chunk.length * 300) / Math.max(0.5, opts.rate)));
      const finished = await speakLocalChunk(chunk, opts, voice, token, timeoutMs);
      if (token !== localSpeechToken) return { ok: false, cancelled: true };
      if (!finished) return { ok: false, error: "Sesli okuma tamamlanamadı." };
    }
    return { ok: true };
  } finally {
    if (token === localSpeechToken) {
      localSpeechActive = false;
      localSpeechCancel = null;
    }
  }
}

async function grabSelection() {
  if (!settings.enabled) {
    setStatus("Eklenti kapalı", "error");
    return;
  }
  const seq = actionSeq;
  setStatus("Seçim alınıyor...", "busy");
  const res = await sendMessage({ type: "GET_SELECTION" }, 15000);
  if (seq !== actionSeq) return;
  if (res.ok && res.text) {
    if (res.text.length > MAX_TEXT_LENGTH) {
      setStatus("Seçili metin çok uzun (maks. 5000)", "error");
      return;
    }
    els.sourceText.value = res.text;
    if (speaking) setStatus("Okunuyor...", "busy");
    else setStatus("Metin alındı");
  } else {
    setStatus(res.error || "Seçili metin bulunamadı", "error");
  }
}

async function translateAndSpeak() {
  if (speaking) return;
  const seq = ++actionSeq;
  readSettingsFromUI();
  persistSettings();

  if (!settings.enabled) {
    setStatus("Eklenti kapalı", "error");
    return;
  }

  cancelLocalSpeech();
  activeSpeechId = null;
  setSpeaking(false);

  let text = getActiveText();
  if (!text) {
    setStatus("Seçim alınıyor...", "busy");
    const sel = await sendMessage({ type: "GET_SELECTION" }, 15000);
    if (seq !== actionSeq) return;
    if (sel && sel.ok && sel.text) {
      text = String(sel.text).trim();
      els.sourceText.value = text;
    }
  }
  if (seq !== actionSeq) return;

  if (!text) {
    setStatus("Metin girin veya seçin", "error");
    els.sourceText.focus();
    return;
  }
  if (text.length > MAX_TEXT_LENGTH) {
    setStatus("Metin çok uzun (maks. 5000)", "error");
    return;
  }

  const sourceLang = settings.sourceLang;
  const targetLang = settings.targetLang;
  els.translateSpeakBtn.disabled = true;
  els.stopBtn.disabled = false;
  setStatus("Çevriliyor...", "busy");
  showTranslated("Çevriliyor...");

  try {
    const res = await sendMessage({
      type: "TRANSLATE_TEXT",
      text,
      sourceLang,
      targetLang
    }, 60000);
    if (seq !== actionSeq) return;
    if (!res.ok) {
      if (res.code === "CANCELLED") return;
      throw new Error(res.error || "Çeviri başarısız.");
    }

    const translated = String(res.translated || "").trim();
    if (!translated) {
      showTranslated("");
      throw new Error("Çeviri boş döndü.");
    }
    showTranslated(translated);

    const speechSettings = sanitizeSettings(settings, DEFAULT_SETTINGS);
    const speakRes = await sendMessage({
      type: "SPEAK_TEXT",
      text: translated,
      settings: speechSettings
    }, 30000);

    if (seq !== actionSeq) {
      if (speakRes && speakRes.ok && speakRes.id) {
        sendMessage({ type: "STOP_SPEAKING", speechId: speakRes.id }, 5000);
      }
      return;
    }

    if (speakRes.ok) {
      activeSpeechId = speakRes.id || null;
      if (activeSpeechId && recentlyFinished.has(activeSpeechId)) {
        recentlyFinished.delete(activeSpeechId);
        activeSpeechId = null;
        setSpeaking(false);
        setStatus(settings.enabled === false ? "Kapalı" : "Hazır");
      } else {
        setSpeaking(true, speechWatchdogMs(translated.length, speechSettings.rate));
      }
      return;
    }

    if (speakRes.code === "CANCELLED") {
      setSpeaking(false);
      return;
    }
    if (speakRes.code === "DISABLED") {
      setSpeaking(false);
      setStatus("Eklenti kapalı", "error");
      return;
    }
    if (speakRes.code !== "SPEECH_FAILED") {
      throw new Error(speakRes.error || "Ses başlatılamadı.");
    }

    // Son çare: popup içinde oku (popup kapanırsa okuma durur)
    activeSpeechId = null;
    const local = await startLocalSpeech(translated, speechSettings);
    if (seq !== actionSeq) return;
    if (local.ok) {
      setSpeaking(false);
      setStatus(settings.enabled === false ? "Kapalı" : "Hazır");
    } else if (!local.cancelled) {
      setSpeaking(false);
      setStatus(local.error || "Sesli okuma başlatılamadı", "error");
    }
  } catch (err) {
    if (seq !== actionSeq) return;
    console.error(err);
    showTranslated("Hata: " + (err && err.message ? err.message : "İşlem başarısız."));
    setSpeaking(false);
    setStatus("Hata oluştu", "error");
  }
}

async function stopSpeaking() {
  actionSeq += 1;
  const pendingId = activeSpeechId;
  activeSpeechId = null;
  cancelLocalSpeech();
  setSpeaking(false);
  setStatus(settings.enabled ? "Durduruldu" : "Kapalı");
  const payload = { type: "STOP_SPEAKING" };
  if (pendingId) payload.speechId = pendingId;
  await sendMessage(payload, 10000);
  setStatus(settings.enabled ? "Durduruldu" : "Kapalı");
}

/* ---------- Olaylar ---------- */
function bindEvents() {
  sourcePicker = createLangPicker(els.sourceLangPicker, {
    includeAuto: true,
    onChange: (code) => {
      settings.sourceLang = code;
      persistSettings();
    }
  });

  targetPicker = createLangPicker(els.targetLangPicker, {
    includeAuto: false,
    onChange: (code) => {
      settings.targetLang = code;
      const selectedVoice = voices.find((v) => v.voiceURI === settings.voiceURI);
      if (
        settings.voiceURI &&
        (!selectedVoice || !(selectedVoice.lang || "").toLowerCase().startsWith(code.toLowerCase()))
      ) {
        settings.voiceURI = "";
      }
      settings.voiceLang = code;
      populateVoices();
      persistSettings();
    }
  });

  els.enabledToggle.addEventListener("change", async () => {
    readSettingsFromUI();
    if (!settings.enabled) {
      syncEnabledUI();
      persistSettings();
      await flushSettings();
      await stopSpeaking();
      setStatus("Kapalı");
    } else {
      persistSettings();
      syncEnabledUI();
      if (!speaking) setStatus("Hazır");
    }
  });

  els.volumeKnob.addEventListener("pointerdown", onPointerDown);
  els.volumeKnob.addEventListener("pointermove", onPointerMove);
  els.volumeKnob.addEventListener("pointerup", onPointerUp);
  els.volumeKnob.addEventListener("pointercancel", onPointerUp);
  els.volumeKnob.addEventListener("wheel", onKnobWheel, { passive: false });
  els.volumeKnob.addEventListener("keydown", onKnobKeydown);

  els.rateRange.addEventListener("input", () => {
    syncRateUI();
    readSettingsFromUI();
    persistSettings();
  });

  els.voiceSelect.addEventListener("change", () => {
    readSettingsFromUI();
    persistSettings();
    const selected = els.voiceSelect.options[els.voiceSelect.selectedIndex];
    if (selected && selected.value) {
      const g = guessGender(selected.dataset.name || selected.textContent);
      els.voiceMeta.textContent = `Seçili ses: ${selected.dataset.name || selected.textContent}${g ? " · " + g + " (tahmini)" : ""}`;
    } else {
      populateVoices();
    }
  });

  els.grabSelectionBtn.addEventListener("click", grabSelection);
  els.translateSpeakBtn.addEventListener("click", translateAndSpeak);
  els.stopBtn.addEventListener("click", stopSpeaking);

  els.sourceText.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      translateAndSpeak();
    }
  });

  window.addEventListener("pagehide", () => {
    flushSettings();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushSettings();
  });
}

/* ---------- Başlat ---------- */
chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.target !== "popup" || message.type !== "SPEECH_FINISHED") return false;
  if (localSpeechActive) return false;

  const rawId = typeof message.id === "string" && message.id.length > 0 && message.id.length <= 128 ? message.id : null;
  if (!rawId) return false;

  recentlyFinished.add(rawId);
  if (recentlyFinished.size > 30) {
    const oldest = recentlyFinished.values().next().value;
    recentlyFinished.delete(oldest);
  }

  if (activeSpeechId && rawId === activeSpeechId) {
    activeSpeechId = null;
    setSpeaking(false);
    setStatus(settings.enabled === false ? "Kapalı" : "Hazır");
  }
  return false;
});

async function init() {
  bindEvents();
  syncRateUI();
  renderKnob(100);
  await loadSettings();
  waitForVoices();
  renderKnob((settings.volume ?? 1) * 100);
  syncEnabledUI();
}

document.addEventListener("DOMContentLoaded", init);
