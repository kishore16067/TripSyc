const { z } = require("zod");

const SUPPORTED_LANGUAGES = [
  { c: "en", n: "English", nat: "English", v: "en-IN", group: "common" },
  { c: "hi", n: "Hindi", nat: "हिन्दी", v: "hi-IN", group: "indian" },
  { c: "ta", n: "Tamil", nat: "தமிழ்", v: "ta-IN", group: "indian" },
  { c: "te", n: "Telugu", nat: "తెలుగు", v: "te-IN", group: "indian" },
  { c: "kn", n: "Kannada", nat: "ಕನ್ನಡ", v: "kn-IN", group: "indian" },
  { c: "ml", n: "Malayalam", nat: "മലയാളം", v: "ml-IN", group: "indian" },
  { c: "mr", n: "Marathi", nat: "मराठी", v: "mr-IN", group: "indian" },
  { c: "gu", n: "Gujarati", nat: "ગુજરાતી", v: "gu-IN", group: "indian" },
  { c: "bn", n: "Bengali", nat: "বাংলা", v: "bn-IN", group: "indian" },
  { c: "pa", n: "Punjabi", nat: "ਪੰਜਾਬੀ", v: "pa-IN", group: "indian" },
  { c: "or", n: "Odia", nat: "ଓଡ଼ିଆ", v: "or-IN", group: "indian" },
  { c: "as", n: "Assamese", nat: "অসমীয়া", v: "as-IN", group: "indian" },
  { c: "ur", n: "Urdu", nat: "اردو", v: "ur-IN", group: "indian" },
  { c: "ne", n: "Nepali", nat: "नेपाली", v: "ne-NP", group: "indian" },
  { c: "sa", n: "Sanskrit", nat: "संस्कृतम्", v: "sa-IN", group: "indian" },
  { c: "sd", n: "Sindhi", nat: "سنڌي", v: "sd-IN", group: "indian" },
  { c: "kok", n: "Konkani", nat: "कोंकणी", v: "kok-IN", group: "indian" },
  { c: "fr", n: "French", nat: "Français", v: "fr-FR", group: "world" },
  { c: "es", n: "Spanish", nat: "Español", v: "es-ES", group: "world" },
  { c: "de", n: "German", nat: "Deutsch", v: "de-DE", group: "world" },
  { c: "it", n: "Italian", nat: "Italiano", v: "it-IT", group: "world" },
  { c: "pt", n: "Portuguese", nat: "Português", v: "pt-PT", group: "world" },
  { c: "ru", n: "Russian", nat: "Русский", v: "ru-RU", group: "world" },
  { c: "ja", n: "Japanese", nat: "日本語", v: "ja-JP", group: "world" },
  { c: "ko", n: "Korean", nat: "한국어", v: "ko-KR", group: "world" },
  { c: "zh-CN", n: "Chinese (Simplified)", nat: "中文", v: "zh-CN", group: "world" },
  { c: "ar", n: "Arabic", nat: "العربية", v: "ar-SA", group: "world" },
];

const TARGET_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.c));
const SOURCE_CODES = new Set(["auto", ...TARGET_CODES]);

const translateRequestSchema = z.object({
  text: z.string().trim().min(1, "Enter text to translate.").max(1500, "Text must be 1500 characters or fewer."),
  from: z.string().trim().default("auto").refine((val) => SOURCE_CODES.has(val), {
    message: "Unsupported source language code.",
  }),
  to: z.string().trim().refine((val) => TARGET_CODES.has(val), {
    message: "Unsupported target language code.",
  }),
});

module.exports = {
  SUPPORTED_LANGUAGES,
  TARGET_CODES,
  SOURCE_CODES,
  translateRequestSchema,
};
