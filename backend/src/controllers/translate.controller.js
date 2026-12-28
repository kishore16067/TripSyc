const { translateText, synthesizeSpeech, SUPPORTED_LANGUAGES } = require("../services/translate.service");

function listLanguages(req, res) {
  res.json({ languages: SUPPORTED_LANGUAGES });
}

async function translate(req, res) {
  const result = await translateText(req.validatedBody);
  res.json(result);
}

async function tts(req, res) {
  const text = String(req.query.text || "").trim();
  const lang = String(req.query.lang || "").trim();
  const result = await synthesizeSpeech({ text, lang });
  res.setHeader("Content-Type", result.contentType);
  res.setHeader("Content-Length", String(result.audio.length));
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("X-TTS-Lang", result.lang);
  res.setHeader("X-TTS-Cache", result.cached ? "HIT" : "MISS");
  res.send(result.audio);
}

module.exports = { listLanguages, translate, tts };
