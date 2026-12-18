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
  sourceLang: document.getElementById("sourceLang"),
  targetLang: document.getElementById("targetLang"),
  rateRange: document.getElementById("rateRange"),
  rateValue: document.getElementById("rateValue"),
  sourceText: document.getElementById("sourceText"),
  translatedText: document.getElementById("translatedText"),
  grabSelectionBtn: document.getElementById("grabSelectionBtn"),
  translateSpeakBtn: document.getElementById("translateSpeakBtn"),
  stopBtn: document.getElementById("stopBtn")
};

function setStatus(text, mode = "") {
  els.statusPill.textContent = text;
  els.statusPill.className = "header-pill" + (mode ? " " + mode : "");
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function sendMessage(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false, error: "Yanıt alınamadı." });
    });
  });
}

function guessGender(name) {
  const n = (name || "").toLowerCase();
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

function populateVoices() {
  voices = window.speechSynthesis.getVoices() || [];
  const current = settings.voiceURI;
  els.voiceSelect.innerHTML = "";

  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "Otomatik (dile göre en uygun)";
  els.voiceSelect.appendChild(defaultOpt);

  // Group: target language voices first, then Turkish, then others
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

  // Restore selection if still present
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

/* ---------- Knob ---------- */
const ARC_CIRCUMFERENCE = 2 * Math.PI * 88; // 552.92
const ARC_GAP = ARC_CIRCUMFERENCE * 0.25; // 270 degrees visible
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

  // Arc: SVG rotated 135deg so start is bottom-left. dasharray shows 270deg max.
  const progress = v / 100;
  const offset = ARC_VISIBLE * (1 - progress);
  els.knobArc.style.strokeDashoffset = String(offset);

  // Ticks
  renderTicks(v);
}

let ticksBuilt = false;
function renderTicks(volume) {
  if (!ticksBuilt) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i <= 20; i++) {
      const a = MIN_ANGLE + (i / 20) * (MAX_ANGLE - MIN_ANGLE);
      const rad = (a - 90) * Math.PI / 180;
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
  // 0deg at top, positive clockwise
  let deg = Math.atan2(dx, -dy) * 180 / Math.PI;
  return deg;
}

function onPointerDown(event) {
  dragging = true;
  els.volumeKnob.setPointerCapture(event.pointerId);
  lastPointerAngle = pointerAngle(event);
  // Also jump to clicked angle if it's a direct click
  const a = lastPointerAngle;
  if (a >= MIN_ANGLE && a <= MAX_ANGLE) {
    setVolume(angleToVolume(a));
  }
}

function onPointerMove(event) {
  if (!dragging) return;
  const a = pointerAngle(event);
  if (a < MIN_ANGLE - 20 || a > MAX_ANGLE + 20) {
    // In the dead zone (bottom gap) ignore
    lastPointerAngle = a;
    return;
  }
  const clamped = clamp(a, MIN_ANGLE, MAX_ANGLE);
  setVolume(angleToVolume(clamped));
  lastPointerAngle = a;
}

function onPointerUp(event) {
  dragging = false;
  try { els.volumeKnob.releasePointerCapture(event.pointerId); } catch (_) {}
}

function onKnobWheel(event) {
  event.preventDefault();
  const delta = event.deltaY < 0 ? 2 : -2;
  setVolume((settings.volume * 100) + delta);
}

function onKnobKeydown(event) {
  let delta = 0;
  if (event.key === "ArrowRight" || event.key === "ArrowUp") delta = 2;
  if (event.key === "ArrowLeft" || event.key === "ArrowDown") delta = -2;
  if (event.key === "Home") { setVolume(0); event.preventDefault(); return; }
  if (event.key === "End") { setVolume(100); event.preventDefault(); return; }
  if (delta !== 0) {
    event.preventDefault();
    setVolume((settings.volume * 100) + delta);
  }
}

/* ---------- Settings ---------- */
async function loadSettings() {
  const res = await sendMessage({ type: "GET_SETTINGS" });
  if (res.ok && res.settings) {
    settings = { ...DEFAULT_SETTINGS, ...res.settings };
  } else {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    settings = { ...DEFAULT_SETTINGS, ...stored };
  }
  applySettingsToUI();
}

function applySettingsToUI() {
  els.enabledToggle.checked = settings.enabled !== false;
  els.sourceLang.value = settings.sourceLang || "auto";
  els.targetLang.value = settings.targetLang || "tr";
  els.rateRange.value = String(settings.rate ?? 1.0);
  syncRateUI();
  renderKnob((settings.volume ?? 1) * 100);
  syncEnabledUI();
}

function syncEnabledUI() {
  const on = settings.enabled !== false;
  els.app.classList.toggle("is-disabled", !on);
  if (!on) {
    setStatus("Kapalı");
  } else {
    setStatus("Hazır");
  }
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
  }, 120);
}

function readSettingsFromUI() {
  settings.enabled = els.enabledToggle.checked;
  settings.sourceLang = els.sourceLang.value;
  settings.targetLang = els.targetLang.value;
  settings.rate = parseFloat(els.rateRange.value);
  // volume is set by knob
  const selected = els.voiceSelect.options[els.voiceSelect.selectedIndex];
  settings.voiceURI = selected ? selected.value : "";
  settings.voiceLang = selected && selected.dataset ? (selected.dataset.lang || settings.targetLang) : settings.targetLang;
}

/* ---------- Actions ---------- */
function getActiveText() {
  return (els.sourceText.value || "").trim();
}

function showTranslated(text) {
  const t = (text || "").trim();
  els.translatedText.textContent = t || "Çeviri burada görünecek.";
  els.translatedText.classList.toggle("placeholder", !t);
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

async function translateAndSpeak() {
  readSettingsFromUI();
  persistSettings();

  if (!settings.enabled) {
    setStatus("Eklenti kapalı", "error");
    return;
  }

  let text = getActiveText();
  if (!text) {
    // Try to grab selection automatically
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

    if (!res.ok) {
      throw new Error(res.error || "Çeviri başarısız.");
    }

    const translated = (res.translated || "").trim();
    showTranslated(translated);
    if (!translated) {
      throw new Error("Çeviri boş döndü.");
    }

    setStatus("Okunuyor...", "busy");
    await speakLocally(translated);
    setStatus("Hazır");
  } catch (err) {
    console.error(err);
    showTranslated("Hata: " + (err && err.message ? err.message : "İşlem başarısız."));
    setStatus("Hata oluştu", "error");
  } finally {
    els.translateSpeakBtn.disabled = false;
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
  return null;
}

async function speakLocally(text) {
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
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

async function stopSpeaking() {
  window.speechSynthesis.cancel();
  await sendMessage({ type: "STOP_IN_ACTIVE_TAB" });
  setStatus("Durduruldu");
}

/* ---------- Wire up ---------- */
function bindEvents() {
  els.enabledToggle.addEventListener("change", async () => {
    readSettingsFromUI();
    syncEnabledUI();
    persistSettings();
    if (!settings.enabled) {
      window.speechSynthesis.cancel();
      await sendMessage({ type: "STOP_IN_ACTIVE_TAB" });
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

  els.sourceLang.addEventListener("change", () => {
    readSettingsFromUI();
    persistSettings();
  });

  els.targetLang.addEventListener("change", () => {
    readSettingsFromUI();
    // If no manual voice selected, keep auto; also refresh voice meta context
    populateVoices();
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

  // Ctrl+Enter to translate
  els.sourceText.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      translateAndSpeak();
    }
  });
}

async function init() {
  bindEvents();
  syncRateUI();
  renderKnob(100);
  await loadSettings();
  waitForVoices();
  // Ensure knob reflects loaded volume
  renderKnob((settings.volume ?? 1) * 100);
  syncEnabledUI();
}

document.addEventListener("DOMContentLoaded", init);
