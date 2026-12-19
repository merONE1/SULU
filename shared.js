/* SULU ortak sabitler ve yardımcılar (background, popup, offscreen) */

const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  targetLang: "tr",
  sourceLang: "auto",
  rate: 1.0,
  pitch: 1.0,
  volume: 1.0,
  voiceURI: "",
  voiceLang: "tr"
});

const SETTINGS_KEYS = Object.freeze(Object.keys(DEFAULT_SETTINGS));

const MAX_TEXT_LENGTH = 5000;
const MAX_SPEECH_LENGTH = 20000;
const SPEECH_CHUNK_MAX = 180;
const SPEECH_CHUNK_ABSOLUTE_MAX = 400;
const MAX_VOICE_URI_LENGTH = 256;
const MAX_VOICE_LANG_LENGTH = 35;

const MIN_RATE = 0.5;
const MAX_RATE = 2.0;
const MIN_PITCH = 0;
const MAX_PITCH = 2.0;
const MIN_VOLUME = 0;
const MAX_VOLUME = 1.0;

const LANGUAGES = Object.freeze([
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
]);

const LANGUAGE_CODE_MAP = new Map(LANGUAGES.map((l) => [l.code.toLowerCase(), l.code]));

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function clampNumber(value, min, max, fallback) {
  if (typeof value !== "number" && typeof value !== "string") return fallback;
  if (typeof value === "string" && value.trim() === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sliceSafeText(value, maxLength) {
  const s = typeof value === "string" ? value : String(value == null ? "" : value);
  if (s.length <= maxLength) return s;
  let cut = Math.max(0, maxLength);
  if (cut > 0) {
    const code = s.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
  }
  return s.slice(0, cut);
}

function cleanTextValue(value, maxLength) {
  if (typeof value !== "string") return "";
  return sliceSafeText(value.replace(/[\u0000-\u001f\u007f]/g, " ").trim(), maxLength);
}

function sanitizeLanguage(value, fallback, allowAuto) {
  if (typeof value !== "string") return fallback;
  const canonical = LANGUAGE_CODE_MAP.get(value.trim().toLowerCase());
  if (!canonical) return fallback;
  if (!allowAuto && canonical === "auto") return fallback;
  return canonical;
}

function sanitizeVoiceLang(value, fallback) {
  if (typeof value !== "string") return fallback;
  const v = value.trim().replace(/_/g, "-");
  if (!v || v.length > MAX_VOICE_LANG_LENGTH) return fallback;
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(v)) return fallback;
  return v;
}

function sanitizeSettings(raw, base = DEFAULT_SETTINGS) {
  const r = isPlainObject(raw) ? raw : {};
  const b = isPlainObject(base) ? base : DEFAULT_SETTINGS;

  const fallback = {
    enabled: typeof b.enabled === "boolean" ? b.enabled : DEFAULT_SETTINGS.enabled,
    targetLang: sanitizeLanguage(b.targetLang, DEFAULT_SETTINGS.targetLang, false),
    sourceLang: sanitizeLanguage(b.sourceLang, DEFAULT_SETTINGS.sourceLang, true),
    rate: clampNumber(b.rate, MIN_RATE, MAX_RATE, DEFAULT_SETTINGS.rate),
    pitch: clampNumber(b.pitch, MIN_PITCH, MAX_PITCH, DEFAULT_SETTINGS.pitch),
    volume: clampNumber(b.volume, MIN_VOLUME, MAX_VOLUME, DEFAULT_SETTINGS.volume),
    voiceURI: cleanTextValue(b.voiceURI, MAX_VOICE_URI_LENGTH),
    voiceLang: sanitizeVoiceLang(b.voiceLang, sanitizeLanguage(b.targetLang, DEFAULT_SETTINGS.targetLang, false))
  };

  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : fallback.enabled,
    targetLang: sanitizeLanguage(r.targetLang, fallback.targetLang, false),
    sourceLang: sanitizeLanguage(r.sourceLang, fallback.sourceLang, true),
    rate: clampNumber(r.rate, MIN_RATE, MAX_RATE, fallback.rate),
    pitch: clampNumber(r.pitch, MIN_PITCH, MAX_PITCH, fallback.pitch),
    volume: clampNumber(r.volume, MIN_VOLUME, MAX_VOLUME, fallback.volume),
    voiceURI: typeof r.voiceURI === "string" ? cleanTextValue(r.voiceURI, MAX_VOICE_URI_LENGTH) : fallback.voiceURI,
    voiceLang: hasOwn(r, "voiceLang") ? sanitizeVoiceLang(r.voiceLang, fallback.voiceLang) : fallback.voiceLang
  };
}

function mergeSettings(base, patch) {
  const current = sanitizeSettings(base, DEFAULT_SETTINGS);
  if (!isPlainObject(patch)) return current;
  const merged = { ...current };
  for (const key of SETTINGS_KEYS) {
    if (hasOwn(patch, key)) merged[key] = patch[key];
  }
  return sanitizeSettings(merged, current);
}

function mergeSpeechSettings(base, overrides) {
  const current = sanitizeSettings(base, DEFAULT_SETTINGS);
  if (!isPlainObject(overrides)) return current;
  const allowed = ["targetLang", "rate", "pitch", "volume", "voiceURI", "voiceLang"];
  const merged = { ...current };
  for (const key of allowed) {
    if (hasOwn(overrides, key)) merged[key] = overrides[key];
  }
  return sanitizeSettings(merged, current);
}

function cleanSpeechText(value, maxLength = MAX_SPEECH_LENGTH) {
  if (typeof value !== "string") return "";
  const withoutControls = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ");
  return sliceSafeText(withoutControls.replace(/\s+/g, " ").trim(), maxLength).trim();
}

function splitSpeechChunks(text, maxLen = SPEECH_CHUNK_MAX) {
  const limit = Math.floor(clampNumber(maxLen, 40, SPEECH_CHUNK_ABSOLUTE_MAX, SPEECH_CHUNK_MAX));
  const clean = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const chunks = [];
  let rest = clean;
  let guard = 0;
  while (rest.length > limit && guard < 500) {
    guard += 1;
    const minCut = Math.max(1, Math.floor(limit * 0.4));
    let cut = -1;

    for (let i = limit - 1; i >= minCut; i--) {
      if ("。！？.!?…;:".includes(rest[i])) {
        let end = i + 1;
        while (end < rest.length && end < limit + 8 && "\"'”’»)]}".includes(rest[end])) end += 1;
        cut = end;
        break;
      }
    }

    if (cut < 0) {
      for (let i = limit; i >= minCut; i--) {
        if (/\s/.test(rest[i] || "")) {
          cut = i;
          break;
        }
      }
    }

    if (cut < 0) {
      cut = limit;
      const code = rest.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff && cut > 1) cut -= 1;
    }

    if (cut <= 0) cut = Math.min(limit, rest.length);
    const part = rest.slice(0, cut).trim();
    if (part) chunks.push(part);
    const next = rest.slice(cut).trim();
    if (next === rest) break;
    rest = next;
  }

  if (rest) chunks.push(rest);
  return chunks;
}

function pickBestVoice(voices, opts) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const list = voices.filter((v) => v && typeof v === "object");
  if (!list.length) return null;

  const options = isPlainObject(opts) ? opts : {};
  const target = sanitizeLanguage(options.targetLang, DEFAULT_SETTINGS.targetLang, false).toLowerCase();
  const voiceURI = cleanTextValue(options.voiceURI, MAX_VOICE_URI_LENGTH);

  if (voiceURI) {
    const exact = list.find((v) => v.voiceURI === voiceURI || v.name === voiceURI);
    if (exact) return exact;
  }

  const lang = sanitizeVoiceLang(options.voiceLang, target).toLowerCase();
  const langMatches = list.filter((v) => String(v.lang || "").toLowerCase().startsWith(lang));
  if (langMatches.length > 0) {
    return langMatches.find((v) => v.localService) || langMatches[0];
  }

  const targetMatches = list.filter((v) => String(v.lang || "").toLowerCase().startsWith(target));
  if (targetMatches.length > 0) {
    return targetMatches.find((v) => v.localService) || targetMatches[0];
  }

  return null;
}
