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

const LANGUAGES = [
  { code: "auto", name: "Otomatik algıla", alias: "auto detect otomatik", auto: true },
  { code: "tr", name: "Türkçe", alias: "turkish turkce" },
  { code: "en", name: "İngilizce", alias: "english ingilizce" },
  { code: "de", name: "Almanca", alias: "german deutsch almanca" },
  { code: "fr", name: "Fransızca", alias: "french francais fransizca" },
  { code: "es", name: "İspanyolca", alias: "spanish espanol ispanyolca" },
  { code: "it", name: "İtalyanca", alias: "italian italiano italyanca" },
  { code: "ru", name: "Rusça", alias: "russian russkiy rusca" },
  { code: "ar", name: "Arapça", alias: "arabic arapca" },
  { code: "ja", name: "Japonca", alias: "japanese nihongo japonca" },
  { code: "ko", name: "Korece", alias: "korean hangugeo korece" },
  { code: "zh-CN", name: "Çince (Basitleştirilmiş)", alias: "chinese simplified mandarin cince" },
  { code: "zh-TW", name: "Çince (Geleneksel)", alias: "chinese traditional cince" },
  { code: "pt", name: "Portekizce", alias: "portuguese portugues portekizce" },
  { code: "nl", name: "Flemenkçe", alias: "dutch nederlands flemenkce" },
  { code: "pl", name: "Lehçe", alias: "polish polski lehce" },
  { code: "el", name: "Yunanca", alias: "greek ellinika yunanca" },
  { code: "hi", name: "Hintçe", alias: "hindi hintce" },
  { code: "bg", name: "Bulgarca", alias: "bulgarian bulgarca" },
  { code: "cs", name: "Çekçe", alias: "czech cestina cekce" },
  { code: "da", name: "Danca", alias: "danish dansk danca" },
  { code: "fi", name: "Fince", alias: "finnish suomi finca" },
  { code: "hu", name: "Macarca", alias: "hungarian magyar macarca" },
  { code: "id", name: "Endonezce", alias: "indonesian bahasa endonezce" },
  { code: "ms", name: "Malayca", alias: "malay melayu malayca" },
  { code: "no", name: "Norveççe", alias: "norwegian norsk norvece" },
  { code: "ro", name: "Romence", alias: "romanian romana romence" },
  { code: "sk", name: "Slovakça", alias: "slovak slovencina slovakca" },
  { code: "sv", name: "İsveççe", alias: "swedish svenska isvecce" },
  { code: "th", name: "Tayca", alias: "thai tayca" },
  { code: "uk", name: "Ukraynaca", alias: "ukrainian ukrainska ukraynaca" },
  { code: "vi", name: "Vietnamca", alias: "vietnamese vietnamca" },
  { code: "he", name: "İbranice", alias: "hebrew ivrit ibranice" },
  { code: "fa", name: "Farsça", alias: "persian farsi farsca" },
  { code: "ur", name: "Urduca", alias: "urdu urduca" },
  { code: "az", name: "Azerice", alias: "azerbaijani azeri azerice" },
  { code: "sr", name: "Sırpça", alias: "serbian srpski sirpca" },
  { code: "hr", name: "Hırvatça", alias: "croatian hrvatski hirvatca" },
  { code: "sl", name: "Slovence", alias: "slovenian slovenscina slovence" },
  { code: "lt", name: "Litvanca", alias: "lithuanian lietuviu litvanca" },
  { code: "lv", name: "Letonca", alias: "latvian latviesu letonca" },
  { code: "et", name: "Estonca", alias: "estonian eesti estonca" },
  { code: "ca", name: "Katalanca", alias: "catalan catala katalanca" },
  { code: "af", name: "Afrikaanca", alias: "afrikaans afrikaanca" },
  { code: "sw", name: "Svahili", alias: "swahili svahili" },
  { code: "tl", name: "Filipince", alias: "filipino tagalog filipince" },
  { code: "ta", name: "Tamilce", alias: "tamil tamilce" },
  { code: "te", name: "Telugu", alias: "telugu" },
  { code: "bn", name: "Bengalce", alias: "bengali bengalce" },
  { code: "gu", name: "Gucaratça", alias: "gujarati gucaratca" },
  { code: "kn", name: "Kannada", alias: "kannada" },
  { code: "ml", name: "Malayalam", alias: "malayalam" },
  { code: "mr", name: "Marathi", alias: "marathi" },
  { code: "pa", name: "Pencapça", alias: "punjabi pencapca" },
  { code: "si", name: "Sinhala", alias: "sinhala" }
];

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
const recentlyFinished = new Set();
let sourcePicker = null;
let targetPicker = null;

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

function sendMessage(payload) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(payload, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: "Yanıt alınamadı." });
      });
    } catch (err) {
      resolve({ ok: false, error: err && err.message ? err.message : String(err) });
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
async function loadSettings() {
  const res = await sendMessage({ type: "GET_SETTINGS" });
  if (res.ok && res.settings) {
    settings = { ...DEFAULT_SETTINGS, ...res.settings };
  } else {
    try {
      const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
      settings = { ...DEFAULT_SETTINGS, ...stored };
    } catch (_) {
      settings = { ...DEFAULT_SETTINGS };
    }
  }
  applySettingsToUI();
}

function applySettingsToUI() {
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
  if (!on) setStatus("Kapalı");
  else setStatus("Hazır");
}

function syncRateUI() {
  const rate = parseFloat(els.rateRange.value);
  els.rateValue.textContent = rate.toFixed(1) + "x";
  const min = parseFloat(els.rateRange.min);
  const max = parseFloat(els.rateRange.max);
  const pct = ((rate - min) / (max - min)) * 100;
  els.rateRange.style.setProperty("--rate-pct", pct + "%");
}

let saveTimer = null;
function persistSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await sendMessage({ type: "SAVE_SETTINGS", settings });
  }, 250);
}

function readSettingsFromUI() {
  settings.enabled = els.enabledToggle.checked;
  settings.rate = parseFloat(els.rateRange.value);
  const selected = els.voiceSelect.options[els.voiceSelect.selectedIndex];
  settings.voiceURI = selected ? selected.value : "";
  settings.voiceLang = selected && selected.dataset && selected.dataset.lang
    ? selected.dataset.lang
    : settings.targetLang;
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

function setSpeaking(value) {
  speaking = Boolean(value);
  clearTimeout(speechTimer);
  if (speaking) {
    els.translateSpeakBtn.disabled = true;
    setStatus("Okunuyor...", "busy");
    speechTimer = setTimeout(() => setSpeaking(false), 5 * 60 * 1000);
  } else {
    els.translateSpeakBtn.disabled = false;
    if (settings.enabled !== false) setStatus("Hazır");
  }
}

async function grabSelection() {
  if (!settings.enabled) {
    setStatus("Eklenti kapalı", "error");
    return;
  }
  setStatus("Seçim alınıyor...", "busy");
  const res = await sendMessage({ type: "GET_SELECTION" });
  if (res.ok && res.text) {
    els.sourceText.value = res.text;
    setStatus("Metin alındı");
  } else {
    setStatus(res.error || "Seçili metin bulunamadı", "error");
  }
}

function pickLocalVoice(voiceURI, voiceLang, targetLang) {
  const all = window.speechSynthesis.getVoices() || [];
  if (voiceURI) {
    const exact = all.find((v) => v.voiceURI === voiceURI || v.name === voiceURI);
    if (exact) return exact;
  }
  const lang = (voiceLang || targetLang || "tr").toLowerCase();
  const matches = all.filter((v) => (v.lang || "").toLowerCase().startsWith(lang));
  if (matches.length > 0) {
    return matches.find((v) => v.localService) || matches[0];
  }
  const targetMatches = all.filter((v) => (v.lang || "").toLowerCase().startsWith((targetLang || "tr").toLowerCase()));
  if (targetMatches.length > 0) {
    return targetMatches.find((v) => v.localService) || targetMatches[0];
  }
  return null;
}

async function speakLocally(text) {
  if (!("speechSynthesis" in window)) throw new Error("Seslendirme desteklenmiyor.");
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = settings.targetLang || "tr";
  utterance.rate = settings.rate ?? 1.0;
  utterance.pitch = settings.pitch ?? 1.0;
  utterance.volume = settings.volume ?? 1.0;

  const chosen = pickLocalVoice(settings.voiceURI, settings.voiceLang, settings.targetLang);
  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang || utterance.lang;
  }

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  });
}

async function translateAndSpeak() {
  readSettingsFromUI();
  persistSettings();

  if (!settings.enabled) {
    setStatus("Eklenti kapalı", "error");
    return;
  }

  let text = getActiveText();
  if (!text) {
    const sel = await sendMessage({ type: "GET_SELECTION" });
    if (sel.ok && sel.text) {
      text = sel.text;
      els.sourceText.value = text;
    }
  }

  if (!text) {
    setStatus("Metin girin veya seçin", "error");
    els.sourceText.focus();
    return;
  }

  if (text.length > MAX_TEXT_LENGTH) {
    setStatus("Metin çok uzun (maks. 5000)", "error");
    return;
  }

  els.translateSpeakBtn.disabled = true;
  setStatus("Çevriliyor...", "busy");
  showTranslated("Çevriliyor...");

  try {
    const res = await sendMessage({
      type: "TRANSLATE_TEXT",
      text,
      sourceLang: settings.sourceLang,
      targetLang: settings.targetLang
    });

    if (!res.ok) throw new Error(res.error || "Çeviri başarısız.");

    const translated = String(res.translated || "").trim();
    showTranslated(translated);
    if (!translated) throw new Error("Çeviri boş döndü.");

    const speakRes = await sendMessage({ type: "SPEAK_TEXT", text: translated, settings });

    if (speakRes.ok) {
      activeSpeechId = speakRes.id || null;
      setSpeaking(true);
      if (activeSpeechId && recentlyFinished.has(activeSpeechId)) {
        recentlyFinished.delete(activeSpeechId);
        activeSpeechId = null;
        setSpeaking(false);
      }
    } else {
      // Son çare: popup içinde oku (popup kapanırsa okuma durur)
      localSpeechActive = true;
      activeSpeechId = null;
      setSpeaking(true);
      try {
        await speakLocally(translated);
      } finally {
        localSpeechActive = false;
        setSpeaking(false);
      }
    }
  } catch (err) {
    console.error(err);
    showTranslated("Hata: " + (err && err.message ? err.message : "İşlem başarısız."));
    setStatus("Hata oluştu", "error");
    els.translateSpeakBtn.disabled = false;
  }
}

async function stopSpeaking() {
  window.speechSynthesis.cancel();
  activeSpeechId = null;
  await sendMessage({ type: "STOP_SPEAKING" });
  setSpeaking(false);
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
    syncEnabledUI();
    persistSettings();
    if (!settings.enabled) {
      window.speechSynthesis.cancel();
      activeSpeechId = null;
      await sendMessage({ type: "STOP_SPEAKING" });
      setSpeaking(false);
      setStatus("Kapalı");
    } else {
      setStatus("Hazır");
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
}

/* ---------- Başlat ---------- */
chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== "SPEECH_FINISHED") return false;
  if (localSpeechActive) return false;

  const id = message.id || null;
  if (id) {
    recentlyFinished.add(id);
    if (recentlyFinished.size > 30) {
      const oldest = recentlyFinished.values().next().value;
      recentlyFinished.delete(oldest);
    }
  }

  if (!id) {
    // Eski içerik betiğinden gelen kimliksiz bitiş
    if (activeSpeechId) {
      activeSpeechId = null;
      setSpeaking(false);
    }
    return false;
  }

  // Sadece güncel okumanın bitişini dikkate al
  if (activeSpeechId && id === activeSpeechId) {
    activeSpeechId = null;
    setSpeaking(false);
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
