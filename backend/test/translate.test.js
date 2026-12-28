const test = require("node:test");
const assert = require("node:assert/strict");
const { detectLanguageByScript, chunkText } = require("../src/services/translate.service");
const app = require("../src/app");

test("detectLanguageByScript accurately identifies Indian and world scripts", () => {
  assert.equal(detectLanguageByScript("नमस्ते, आप कैसे हैं?"), "hi");
  assert.equal(detectLanguageByScript("வணக்கம் நண்பரே"), "ta");
  assert.equal(detectLanguageByScript("నమస్కారం మీరు ఎలా ఉన్నారు"), "te");
  assert.equal(detectLanguageByScript("ನಮಸ್ಕಾರ"), "kn");
  assert.equal(detectLanguageByScript("നമസ്കാരം"), "ml");
  assert.equal(detectLanguageByScript("નમસ્તે"), "gu");
  assert.equal(detectLanguageByScript("নমস্কার কেমন আছেন"), "bn");
  assert.equal(detectLanguageByScript("নমস্কাৰ"), "as");
  assert.equal(detectLanguageByScript("ਸਤ ਸ੍ਰੀ ਅਕਾਲ"), "pa");
  assert.equal(detectLanguageByScript("ନମସ୍କାର"), "or");
  assert.equal(detectLanguageByScript("السلام علیکم آپ کیسے ہیں"), "ur");
  assert.equal(detectLanguageByScript("こんにちは"), "ja");
  assert.equal(detectLanguageByScript("Hello there"), "en");
});

test("chunkText splits long text cleanly without dropping content", () => {
  const long = "First sentence here. ".repeat(40);
  const chunks = chunkText(long, 200);
  assert.ok(chunks.length >= 4);
  for (const c of chunks) {
    assert.ok(c.length <= 200);
  }
});

test("GET /api/translate/languages returns supported languages including Indian languages", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(`${base}/api/translate/languages`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.languages));
  const codes = new Set(body.languages.map((l) => l.c));
  for (const expected of ["en", "hi", "ta", "te", "kn", "ml", "mr", "gu", "bn", "pa", "or", "as", "ur", "ne", "sa"]) {
    assert.ok(codes.has(expected), `Missing language code: ${expected}`);
  }
});

test("POST /api/translate validates input and handles identity translation", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const bad = await fetch(`${base}/api/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "", from: "en", to: "hi" }),
  });
  assert.equal(bad.status, 400);

  const badLang = await fetch(`${base}/api/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Hello", from: "en", to: "auto" }),
  });
  assert.equal(badLang.status, 400);

  const same = await fetch(`${base}/api/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Hello", from: "en", to: "en" }),
  });
  assert.equal(same.status, 200);
  const sameBody = await same.json();
  assert.equal(sameBody.text, "Hello");
  assert.equal(sameBody.provider, "Identity");
});
