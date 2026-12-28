const env = require("../config/env");
const HttpError = require("../utils/http-error");
const { SUPPORTED_LANGUAGES, TARGET_CODES } = require("../schemas/translate.schema");

const MAX_CACHE_ENTRIES = 500;
const MAX_TTS_CACHE_ENTRIES = 120;
const cache = new Map();
const ttsCache = new Map();

function getMapCache(map, key) {
  if (!map.has(key)) return null;
  const value = map.get(key);
  map.delete(key);
  map.set(key, value);
  return value;
}

function setMapCache(map, key, value, maxSize) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

const TTS_LANG_MAP = {
  en: "en",
  hi: "hi",
  ta: "ta",
  te: "te",
  kn: "kn",
  ml: "ml",
  mr: "mr",
  gu: "gu",
  bn: "bn",
  pa: "pa",
  or: "or",
  as: "as",
  ur: "ur",
  ne: "ne",
  sa: "sa",
  sd: "sd",
  kok: "kok",
  fr: "fr",
  es: "es",
  de: "de",
  it: "it",
  pt: "pt",
  ru: "ru",
  ja: "ja",
  ko: "ko",
  "zh-CN": "zh-CN",
  ar: "ar",
};

function resolveTtsLang(code) {
  const clean = String(code || "").trim();
  if (TTS_LANG_MAP[clean]) return TTS_LANG_MAP[clean];
  const base = clean.split("-")[0];
  if (TTS_LANG_MAP[base]) return TTS_LANG_MAP[base];
  return null;
}

async function fetchTtsChunk(text, tl) {
  const url =
    "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob" +
    `&tl=${encodeURIComponent(tl)}` +
    `&q=${encodeURIComponent(text)}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; Tripsyc/1.0)",
      Accept: "audio/mpeg,audio/*;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const err = new Error(`TTS upstream HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  const contentType = response.headers.get("content-type") || "";
  if (contentType && !/audio|octet-stream/i.test(contentType)) {
    throw new Error("TTS upstream returned non-audio content.");
  }
  const buf = Buffer.from(await response.arrayBuffer());
  if (!buf.length) throw new Error("TTS upstream returned empty audio.");
  return buf;
}

async function synthesizeSpeech({ text, lang }) {
  const clean = String(text || "").trim().slice(0, 600);
  if (!clean) throw new HttpError(400, "Enter text to play.");
  const tl = resolveTtsLang(lang);
  if (!tl) throw new HttpError(400, "Unsupported language for speech playback.");

  const cacheKey = `${tl}|${clean}`;
  const cached = getMapCache(ttsCache, cacheKey);
  if (cached) return { audio: cached, contentType: "audio/mpeg", lang: tl, cached: true };

  const chunks = chunkText(clean, 175);
  const buffers = [];
  for (const part of chunks) {
    try {
      buffers.push(await fetchTtsChunk(part, tl));
    } catch (error) {
      if (error && (error.status === 400 || error.status === 404)) {
        throw new HttpError(404, `Cloud voice playback is not available for ${languageName(lang)}.`);
      }
      console.error(`TTS chunk failed for ${tl}:`, error && error.message ? error.message : error);
      throw new HttpError(502, `Could not generate audio for ${languageName(lang)} right now.`);
    }
  }

  const audio = Buffer.concat(buffers);
  setMapCache(ttsCache, cacheKey, audio, MAX_TTS_CACHE_ENTRIES);
  return { audio, contentType: "audio/mpeg", lang: tl, cached: false };
}

function languageName(code) {
  const found = SUPPORTED_LANGUAGES.find((l) => l.c === code);
  return found ? found.n : code;
}

function getCache(key) {
  if (!cache.has(key)) return null;
  const value = cache.get(key);
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function setCache(key, value) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
}

/**
 * Lightweight Unicode-script language detector as a reliable baseline when
 * `from === "auto"` (especially useful for Indian scripts and MyMemory).
 */
function detectLanguageByScript(text) {
  const sample = String(text || "");
  const counts = [
    { code: "ta", re: /[\u0B80-\u0BFF]/g },
    { code: "te", re: /[\u0C00-\u0C7F]/g },
    { code: "kn", re: /[\u0C80-\u0CFF]/g },
    { code: "ml", re: /[\u0D00-\u0D7F]/g },
    { code: "gu", re: /[\u0A80-\u0AFF]/g },
    { code: "pa", re: /[\u0A00-\u0A7F]/g },
    { code: "or", re: /[\u0B00-\u0B7F]/g },
    { code: "bn", re: /[\u0980-\u09FF]/g },
    { code: "hi", re: /[\u0900-\u097F]/g },
    { code: "ja", re: /[\u3040-\u30FF]/g },
    { code: "ko", re: /[\uAC00-\uD7AF\u1100-\u11FF]/g },
    { code: "zh-CN", re: /[\u4E00-\u9FFF]/g },
    { code: "ru", re: /[\u0400-\u04FF]/g },
    { code: "ar", re: /[\u0600-\u06FF]/g },
  ];

  let bestCode = "en";
  let bestCount = 0;
  for (const item of counts) {
    const match = sample.match(item.re);
    const n = match ? match.length : 0;
    if (n > bestCount) {
      bestCount = n;
      bestCode = item.code;
    }
  }

  // Distinguish Assamese from Bengali using characteristic letters (ৰ / ৱ)
  if (bestCode === "bn" && /[\u09F0\u09F1]/.test(sample)) {
    bestCode = "as";
  }
  // Distinguish Urdu from Arabic using characteristic letters (ٹ ڈ ڑ ں ے ہ)
  if (bestCode === "ar" && /[\u0679\u0688\u0691\u06BA\u06D2\u06C1\u06BE\u06AF\u067E\u0686\u0698]/.test(sample)) {
    bestCode = "ur";
  }

  return bestCode;
}

function chunkText(text, maxLen = 450) {
  const clean = String(text || "").trim();
  if (clean.length <= maxLen) return [clean];
  const parts = clean.match(/[^.!?\n]+[.!?\n]*/g) || [clean];
  const chunks = [];
  let current = "";
  for (let part of parts) {
    if ((current + part).length > maxLen && current) {
      chunks.push(current.trim());
      current = "";
    }
    while (part.length > maxLen) {
      const slice = part.slice(0, maxLen);
      const cut = slice.lastIndexOf(" ");
      const splitAt = cut > maxLen * 0.5 ? cut : maxLen;
      chunks.push(part.slice(0, splitAt).trim());
      part = part.slice(splitAt).trimStart();
    }
    current += part;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function fetchJson(url, options = {}, timeoutMs = 10000) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const err = new Error(`Upstream HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  return response.json();
}

async function translateViaLibreTranslate(text, from, to) {
  if (!env.LIBRETRANSLATE_URL) throw new Error("LibreTranslate not configured.");
  const base = env.LIBRETRANSLATE_URL.replace(/\/+$/, "");
  const payload = {
    q: text,
    source: from === "auto" ? "auto" : from.split("-")[0],
    target: to.split("-")[0],
    format: "text",
  };
  if (env.LIBRETRANSLATE_API_KEY) payload.api_key = env.LIBRETRANSLATE_API_KEY;
  const data = await fetchJson(`${base}/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }, 12000);
  if (!data || typeof data.translatedText !== "string" || !data.translatedText.trim()) {
    throw new Error("LibreTranslate returned empty text.");
  }
  const detected = data.detectedLanguage && data.detectedLanguage.language ? data.detectedLanguage.language : "";
  return {
    text: data.translatedText.trim(),
    detected: detected === "zh" ? "zh-CN" : detected,
    provider: "LibreTranslate",
  };
}

async function translateViaGoogleGTX(text, from, to) {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(from || "auto")}` +
    `&tl=${encodeURIComponent(to)}` +
    `&dt=t&q=${encodeURIComponent(text)}`;
  const data = await fetchJson(url, {
    headers: { "User-Agent": "Tripsyc/1.0" },
  }, 12000);
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("Invalid response from Google translation endpoint.");
  }
  const translated = data[0]
    .map((part) => (Array.isArray(part) && typeof part[0] === "string" ? part[0] : ""))
    .join("")
    .trim();
  if (!translated) throw new Error("Empty response from Google translation endpoint.");
  const detected = typeof data[2] === "string" ? data[2] : "";
  return { text: translated, detected, provider: "Google Translate" };
}

async function translateViaMyMemory(text, from, to) {
  const resolvedFrom = from === "auto" ? detectLanguageByScript(text) : from;
  if (resolvedFrom === to) {
    return { text: text.trim(), detected: resolvedFrom, provider: "MyMemory" };
  }
  const chunks = chunkText(text, 450);
  const translatedChunks = [];
  for (const part of chunks) {
    let url =
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(part)}` +
      `&langpair=${encodeURIComponent(`${resolvedFrom}|${to}`)}`;
    if (env.MYMEMORY_EMAIL) {
      url += `&de=${encodeURIComponent(env.MYMEMORY_EMAIL)}`;
    }
    const data = await fetchJson(url, {}, 12000);
    const status = Number(data && data.responseStatus);
    const out = data && data.responseData && data.responseData.translatedText;
    if (status === 429 || /MYMEMORY WARNING/i.test(out || "")) {
      const err = new Error("MyMemory daily limit reached.");
      err.status = 429;
      throw err;
    }
    if (status !== 200 || !out || !String(out).trim()) {
      throw new Error((data && data.responseDetails) || "MyMemory could not translate that text.");
    }
    translatedChunks.push(String(out).trim());
  }
  return {
    text: translatedChunks.join(" ").replace(/\s+/g, " ").trim(),
    detected: from === "auto" ? resolvedFrom : from,
    provider: "MyMemory",
  };
}

async function translateViaAI(text, from, to) {
  if (!env.AI_PROVIDER_API_KEY) throw new Error("AI translation fallback not configured.");
  const endpoint = new URL("chat/completions", env.AI_PROVIDER_BASE_URL.replace(/\/?$/, "/"));
  const srcLabel = from === "auto" ? "the automatically detected source language" : languageName(from);
  const dstLabel = languageName(to);
  const data = await fetchJson(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.AI_PROVIDER_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.AI_PROVIDER_MODEL,
      response_format: { type: "json_object" },
      temperature: 0.1,
      max_tokens: 1000,
      messages: [
        {
          role: "system",
          content: 'You are a precise travel translator. Return only a JSON object: {"translation":"...","detected":"ISO-code"}. Preserve meaning and tone naturally.',
        },
        {
          role: "user",
          content: `Translate the following text from ${srcLabel} to ${dstLabel} (${to}):\n\n${text}`,
        },
      ],
    }),
  }, 15000);
  const raw = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (typeof raw !== "string") throw new Error("AI provider returned empty translation.");
  const parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  if (!parsed || typeof parsed.translation !== "string" || !parsed.translation.trim()) {
    throw new Error("AI provider returned invalid translation JSON.");
  }
  const detected = typeof parsed.detected === "string" && TARGET_CODES.has(parsed.detected)
    ? parsed.detected
    : detectLanguageByScript(text);
  return {
    text: parsed.translation.trim(),
    detected: from === "auto" ? detected : from,
    provider: "AI Translator",
  };
}

async function translateText({ text, from = "auto", to }) {
  const clean = String(text || "").trim();
  if (!clean) throw new HttpError(400, "Enter text to translate.");
  if (from !== "auto" && from === to) {
    return { text: clean, detected: from, provider: "Identity", cached: false };
  }

  const cacheKey = `${from}|${to}|${clean}`;
  const cached = getCache(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const providers = [];
  if (env.LIBRETRANSLATE_URL) providers.push(translateViaLibreTranslate);
  providers.push(translateViaGoogleGTX);
  providers.push(translateViaMyMemory);
  if (env.AI_PROVIDER_API_KEY) providers.push(translateViaAI);

  const errors = [];
  let sawRateLimit = false;
  for (const provider of providers) {
    try {
      const result = await provider(clean, from, to);
      const detectedCode = result.detected && TARGET_CODES.has(result.detected)
        ? result.detected
        : (from === "auto" ? detectLanguageByScript(clean) : from);
      const normalized = {
        text: result.text,
        detected: detectedCode,
        provider: result.provider,
        cached: false,
      };
      setCache(cacheKey, normalized);
      return normalized;
    } catch (err) {
      if (err && err.status === 429) sawRateLimit = true;
      errors.push(`${provider.name}: ${err && err.message ? err.message : "failed"}`);
    }
  }

  console.error("All translation providers failed:", errors.join(" | "));
  if (sawRateLimit) {
    throw new HttpError(429, "Translation rate limit reached. Please wait a moment and try again.");
  }
  throw new HttpError(502, "Translation services are currently unavailable. Please check your connection and try again.");
}

module.exports = {
  translateText,
  synthesizeSpeech,
  resolveTtsLang,
  detectLanguageByScript,
  chunkText,
  SUPPORTED_LANGUAGES,
};
