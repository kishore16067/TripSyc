/* ==========================================================
   Tripsyc — translator.js
   Travel translator using the Tripsyc backend /api/translate
   (multi-provider fallback with Indian language detection),
   TripSyncSpeech for reliable voice playback, browser speech
   recognition for voice input, and a built-in phrasebook.
   Exposes window.TripSync.mountTranslator and translateText.
   ========================================================== */
(function () {
  'use strict';

  if (!document.querySelector('link[href="translator.css"]')) {
    var lk = document.createElement('link');
    lk.rel = 'stylesheet';
    lk.href = 'translator.css';
    document.head.appendChild(lk);
  }

  /* ---------- languages (c = API code, v = speech locale) ---------- */
  var LANGS = [
    { c: 'auto', n: 'Detect language', nat: 'Auto detect', v: '' },
    { c: 'en', n: 'English', nat: 'English', v: 'en-IN' },
    { c: 'hi', n: 'Hindi', nat: 'हिन्दी', v: 'hi-IN' },
    { c: 'ta', n: 'Tamil', nat: 'தமிழ்', v: 'ta-IN' },
    { c: 'te', n: 'Telugu', nat: 'తెలుగు', v: 'te-IN' },
    { c: 'kn', n: 'Kannada', nat: 'ಕನ್ನಡ', v: 'kn-IN' },
    { c: 'ml', n: 'Malayalam', nat: 'മലയാളം', v: 'ml-IN' },
    { c: 'mr', n: 'Marathi', nat: 'मराठी', v: 'mr-IN' },
    { c: 'gu', n: 'Gujarati', nat: 'ગુજરાતી', v: 'gu-IN' },
    { c: 'bn', n: 'Bengali', nat: 'বাংলা', v: 'bn-IN' },
    { c: 'pa', n: 'Punjabi', nat: 'ਪੰਜਾਬੀ', v: 'pa-IN' },
    { c: 'or', n: 'Odia', nat: 'ଓଡ଼ିଆ', v: 'or-IN' },
    { c: 'as', n: 'Assamese', nat: 'অসমীয়া', v: 'as-IN' },
    { c: 'ur', n: 'Urdu', nat: 'اردو', v: 'ur-IN' },
    { c: 'ne', n: 'Nepali', nat: 'नेपाली', v: 'ne-NP' },
    { c: 'sa', n: 'Sanskrit', nat: 'संस्कृतम्', v: 'sa-IN' },
    { c: 'sd', n: 'Sindhi', nat: 'سنڌي', v: 'sd-IN' },
    { c: 'kok', n: 'Konkani', nat: 'कोंकणी', v: 'kok-IN' },
    { c: 'fr', n: 'French', nat: 'Français', v: 'fr-FR' },
    { c: 'es', n: 'Spanish', nat: 'Español', v: 'es-ES' },
    { c: 'de', n: 'German', nat: 'Deutsch', v: 'de-DE' },
    { c: 'it', n: 'Italian', nat: 'Italiano', v: 'it-IT' },
    { c: 'pt', n: 'Portuguese', nat: 'Português', v: 'pt-PT' },
    { c: 'ru', n: 'Russian', nat: 'Русский', v: 'ru-RU' },
    { c: 'ja', n: 'Japanese', nat: '日本語', v: 'ja-JP' },
    { c: 'ko', n: 'Korean', nat: '한국어', v: 'ko-KR' },
    { c: 'zh-CN', n: 'Chinese (Simplified)', nat: '中文', v: 'zh-CN' },
    { c: 'ar', n: 'Arabic', nat: 'العربية', v: 'ar-SA' }
  ];

  function lang(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].c === code) return LANGS[i];
    return { c: code || 'auto', n: code || 'Unknown', nat: '', v: 'en-IN' };
  }

  /* State / region -> main local language */
  var STATE_LANG = [
    ['Andhra Pradesh', 'te'], ['Assam', 'as'], ['Bihar', 'hi'], ['Chhattisgarh', 'hi'], ['Delhi', 'hi'],
    ['Goa', 'kok'], ['Gujarat', 'gu'], ['Haryana', 'hi'], ['Himachal Pradesh', 'hi'], ['Jammu & Kashmir', 'ur'],
    ['Jharkhand', 'hi'], ['Karnataka', 'kn'], ['Kerala', 'ml'], ['Ladakh', 'hi'], ['Madhya Pradesh', 'hi'],
    ['Maharashtra', 'mr'], ['Odisha', 'or'], ['Punjab', 'pa'], ['Rajasthan', 'hi'], ['Sikkim', 'ne'],
    ['Tamil Nadu', 'ta'], ['Telangana', 'te'], ['Uttar Pradesh', 'hi'], ['Uttarakhand', 'hi'], ['West Bengal', 'bn']
  ];

  var PHRASES = [
    { cat: 'Basics', items: ['Hello', 'Thank you', 'Please', 'Sorry', 'Yes', 'No', 'I do not understand', 'Do you speak English?', 'Please speak slowly'] },
    { cat: 'Getting around', items: ['Where is the bus stand?', 'Where is the railway station?', 'How much is the fare?', 'Please take me to this address', 'Please use the meter', 'Is it far from here?', 'Where is the nearest ATM?'] },
    { cat: 'Food', items: ['I am vegetarian', 'Not too spicy, please', 'Can I have some water?', 'What is a local special dish?', 'The bill, please', 'Is this dish spicy?', 'I am allergic to nuts'] },
    { cat: 'Stay', items: ['Do you have a room available?', 'What is the price per night?', 'Is breakfast included?', 'What time is check-out?', 'Is there Wi-Fi?', 'Please clean the room'] },
    { cat: 'Shopping', items: ['How much does this cost?', 'That is too expensive', 'Can you give a discount?', 'Do you accept UPI?', 'Can I pay by card?'] },
    { cat: 'Emergency', items: ['I need help', 'Please call the police', 'I need a doctor', 'Where is the nearest hospital?', 'I lost my bag', 'I am lost'] }
  ];

  var KEY = 'tripsync_translator_v1';
  var MAX_RECENT = 12;

  function readStore() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && typeof s === 'object') return s;
    } catch (e) {}
    return {};
  }
  function writeStore(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  function apiBase() {
    var base = window.TRIPSYNC_API_BASE || '/api';
    return String(base).replace(/\/+$/, '');
  }

  /* ---------- translation via backend /api/translate (+ browser fallback) ---------- */
  var translationCache = {};

  function detectScriptBrowser(text) {
    var s = String(text || '');
    var checks = [
      ['ta', /[\u0B80-\u0BFF]/g], ['te', /[\u0C00-\u0C7F]/g], ['kn', /[\u0C80-\u0CFF]/g],
      ['ml', /[\u0D00-\u0D7F]/g], ['gu', /[\u0A80-\u0AFF]/g], ['pa', /[\u0A00-\u0A7F]/g],
      ['or', /[\u0B00-\u0B7F]/g], ['bn', /[\u0980-\u09FF]/g], ['hi', /[\u0900-\u097F]/g],
      ['ja', /[\u3040-\u30FF]/g], ['ko', /[\uAC00-\uD7AF\u1100-\u11FF]/g], ['zh-CN', /[\u4E00-\u9FFF]/g],
      ['ru', /[\u0400-\u04FF]/g], ['ar', /[\u0600-\u06FF]/g]
    ];
    var best = 'en', bestN = 0;
    for (var i = 0; i < checks.length; i++) {
      var m = s.match(checks[i][1]);
      var n = m ? m.length : 0;
      if (n > bestN) { bestN = n; best = checks[i][0]; }
    }
    if (best === 'bn' && /[\u09F0\u09F1]/.test(s)) best = 'as';
    if (best === 'ar' && /[\u0679\u0688\u0691\u06BA\u06D2\u06C1\u06BE\u06AF\u067E\u0686\u0698]/.test(s)) best = 'ur';
    return best;
  }

  function chunkTextBrowser(text, maxLen) {
    var clean = String(text || '').trim();
    if (clean.length <= maxLen) return [clean];
    var parts = clean.match(/[^.!?\n]+[.!?\n]*/g) || [clean];
    var chunks = [], current = '';
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if ((current + part).length > maxLen && current) {
        chunks.push(current.trim());
        current = '';
      }
      while (part.length > maxLen) {
        var slice = part.slice(0, maxLen);
        var cut = slice.lastIndexOf(' ');
        var splitAt = cut > maxLen * 0.5 ? cut : maxLen;
        chunks.push(part.slice(0, splitAt).trim());
        part = part.slice(splitAt).trimStart();
      }
      current += part;
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks;
  }

  function translateViaGoogleBrowser(text, from, to) {
    var url = 'https://translate.googleapis.com/translate_a/single?client=gtx' +
      '&sl=' + encodeURIComponent(from || 'auto') +
      '&tl=' + encodeURIComponent(to) +
      '&dt=t&q=' + encodeURIComponent(text);
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('Google HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      if (!Array.isArray(data) || !Array.isArray(data[0])) {
        throw new Error('Invalid Google translation response.');
      }
      var out = data[0].map(function (p) {
        return Array.isArray(p) && typeof p[0] === 'string' ? p[0] : '';
      }).join('').trim();
      if (!out) throw new Error('Empty Google translation.');
      return {
        text: out,
        detected: typeof data[2] === 'string' ? data[2] : '',
        provider: 'Google Translate (direct)',
        cached: false
      };
    });
  }

  function translateViaMyMemoryBrowser(text, from, to) {
    var resolvedFrom = (!from || from === 'auto') ? detectScriptBrowser(text) : from;
    if (resolvedFrom === to) {
      return Promise.resolve({ text: text.trim(), detected: resolvedFrom, provider: 'MyMemory (direct)', cached: false });
    }
    var chunks = chunkTextBrowser(text, 450);
    return chunks.reduce(function (chain, part) {
      return chain.then(function (acc) {
        var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(part) +
          '&langpair=' + encodeURIComponent(resolvedFrom + '|' + to);
        return fetch(url).then(function (r) {
          if (!r.ok) throw new Error('MyMemory HTTP ' + r.status);
          return r.json();
        }).then(function (data) {
          var status = Number(data && data.responseStatus);
          var out = data && data.responseData && data.responseData.translatedText;
          if (status === 429 || /MYMEMORY WARNING/i.test(out || '')) {
            throw new Error('MyMemory rate limit reached.');
          }
          if (status !== 200 || !out || !String(out).trim()) {
            throw new Error('MyMemory could not translate that text.');
          }
          acc.push(String(out).trim());
          return acc;
        });
      });
    }, Promise.resolve([])).then(function (parts) {
      return {
        text: parts.join(' ').replace(/\s+/g, ' ').trim(),
        detected: (!from || from === 'auto') ? resolvedFrom : from,
        provider: 'MyMemory (direct)',
        cached: false
      };
    });
  }

  function translateViaBrowserFallback(text, from, to, originalErr) {
    return translateViaGoogleBrowser(text, from, to).catch(function () {
      return translateViaMyMemoryBrowser(text, from, to);
    }).catch(function () {
      throw originalErr || new Error('Translation failed. Please wait a moment and try again.');
    });
  }

  function translate(text, from, to) {
    var clean = String(text || '').trim();
    if (!clean) return Promise.reject(new Error('Type or speak something to translate.'));
    if (to === 'auto') return Promise.reject(new Error('Choose a language to translate into.'));
    if (from === to) return Promise.reject(new Error('Pick two different languages.'));

    var cacheKey = from + '|' + to + '|' + clean;
    if (translationCache[cacheKey]) {
      return Promise.resolve({
        text: translationCache[cacheKey].text,
        detected: translationCache[cacheKey].detected,
        provider: translationCache[cacheKey].provider,
        cached: true
      });
    }

    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);

    return fetch(apiBase() + '/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, from: from || 'auto', to: to }),
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) {
        if (!r.ok) {
          var err = new Error((body && body.error) || ('Translation failed (HTTP ' + r.status + ').'));
          err.status = r.status;
          throw err;
        }
        if (!body || !body.text) {
          throw new Error('Translation service returned an empty result.');
        }
        var result = {
          text: String(body.text).trim(),
          detected: body.detected || '',
          provider: body.provider || 'Tripsyc',
          cached: !!body.cached
        };
        translationCache[cacheKey] = result;
        return result;
      });
    }).catch(function (e) {
      if (e && e.name === 'AbortError') {
        throw new Error('The translation request timed out. Please try again.');
      }
      // If server is rate-limited/unavailable on shared cloud IPs (429/502/503/504)
      // or unreachable, retry directly from the user's browser IP.
      var shouldFallback = (e instanceof TypeError) ||
        (e && (e.status === 429 || e.status === 502 || e.status === 503 || e.status === 504));
      if (shouldFallback) {
        return translateViaBrowserFallback(clean, from, to, e).then(function (fallbackResult) {
          translationCache[cacheKey] = fallbackResult;
          return fallbackResult;
        });
      }
      throw e;
    }).finally(function () {
      clearTimeout(timer);
    });
  }

  /* ---------- helpers ---------- */
  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function langOptions(sel, includeAuto) {
    return LANGS.filter(function (l) { return includeAuto || l.c !== 'auto'; }).map(function (l) {
      return '<option value="' + esc(l.c) + '"' + (l.c === sel ? ' selected' : '') + '>' +
        esc(l.n) + (l.nat ? ' · ' + esc(l.nat) : '') + '</option>';
    }).join('');
  }

  function fmtTime(ts) {
    if (!ts) return '';
    try {
      var d = new Date(ts);
      var diffMin = Math.round((Date.now() - ts) / 60000);
      if (diffMin < 1) return 'just now';
      if (diffMin < 60) return diffMin + 'm ago';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  /* ---------- speech helper ---------- */
  function createSpeechController() {
    if (window.TripSyncSpeech && typeof window.TripSyncSpeech.createPlayer === 'function') {
      var info = window.TripSyncSpeech.getBrowserSpeech(window);
      if (info && info.supported) {
        return {
          supported: true,
          player: window.TripSyncSpeech.createPlayer(info.synthesis, info.Utterance)
        };
      }
      return { supported: false, player: null };
    }
    var syn = window.speechSynthesis || null;
    var Utt = window.SpeechSynthesisUtterance || null;
    return {
      supported: !!(syn && typeof Utt === 'function'),
      player: null,
      fallbackSyn: syn,
      fallbackUtt: Utt
    };
  }

  /* ---------- mount ---------- */
  function mount(root, opts) {
    opts = opts || {};
    if (!root || root.getAttribute('data-tr-mounted')) return;
    root.setAttribute('data-tr-mounted', '1');

    var store = readStore();
    var fromCode = store.from || 'auto';
    var toCode = store.to || 'hi';
    if (toCode === 'auto') toCode = 'hi';
    if (fromCode === toCode) toCode = fromCode === 'en' ? 'hi' : 'en';

    root.classList.add('tr');
    if (opts.compact) root.classList.add('tr-compact');

    var phraseHtml = PHRASES.map(function (g, i) {
      return '<div class="tr-group' + (i === 0 ? ' on' : '') + '" data-group="' + i + '">' +
        g.items.map(function (p) {
          return '<button type="button" class="tr-phrase" data-phrase="' + esc(p) + '">' + esc(p) + '</button>';
        }).join('') + '</div>';
    }).join('');
    var phraseTabs = PHRASES.map(function (g, i) {
      return '<button type="button" class="tr-tab' + (i === 0 ? ' on' : '') + '" data-tab="' + i + '">' + esc(g.cat) + '</button>';
    }).join('');

    root.innerHTML =
      '<div class="tr-card">' +
        '<label class="tr-state"><span class="label">Travelling to (optional)</span>' +
          '<select data-role="state"><option value="">Pick an Indian state to auto-select its language</option>' +
          STATE_LANG.map(function (s) {
            return '<option value="' + esc(s[1]) + '">' + esc(s[0]) + ' → ' + esc(lang(s[1]).n) + '</option>';
          }).join('') +
          '</select></label>' +
        '<div class="tr-langs">' +
          '<label><span class="label">From</span><select data-role="from">' + langOptions(fromCode, true) + '</select></label>' +
          '<button type="button" class="tr-swap" data-role="swap" title="Swap languages" aria-label="Swap languages">⇄</button>' +
          '<label><span class="label">To</span><select data-role="to">' + langOptions(toCode, false) + '</select></label>' +
        '</div>' +
        '<div class="tr-inbox">' +
          '<textarea data-role="input" rows="' + (opts.compact ? 3 : 4) + '" maxlength="1500" placeholder="Type or tap the mic to speak…" aria-label="Text to translate"></textarea>' +
          '<div class="tr-tools">' +
            '<button type="button" class="tr-ico" data-role="mic" title="Speak instead of typing" aria-label="Voice input">🎤</button>' +
            '<button type="button" class="tr-ico" data-role="clear" title="Clear" aria-label="Clear text">✕</button>' +
            '<span class="tr-count" data-role="count">0 / 1500</span>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn small tr-go" data-role="go">Translate</button>' +
        '<div class="tr-status" data-role="status" role="status" aria-live="polite"></div>' +
        '<div class="tr-out" data-role="outbox" hidden>' +
          '<div class="tr-out-head">' +
            '<span class="label" data-role="outlabel">Translation</span>' +
            '<span class="tr-provider" data-role="provider"></span>' +
          '</div>' +
          '<p class="tr-result" data-role="output" lang=""></p>' +
          '<div class="tr-actions">' +
            '<button type="button" class="tr-act" data-role="speak">🔊 Listen</button>' +
            '<button type="button" class="tr-act" data-role="copy">⧉ Copy</button>' +
            '<button type="button" class="tr-act" data-role="show">👁 Show full screen</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="tr-card">' +
        '<h3 class="tr-h">Travel phrasebook</h3>' +
        '<p class="tr-note">Tap a phrase to translate it into the language selected above.</p>' +
        '<div class="tr-tabs">' + phraseTabs + '</div>' + phraseHtml +
      '</div>' +
      '<div class="tr-card" data-role="recentbox" hidden>' +
        '<div class="tr-recent-head">' +
          '<h3 class="tr-h">Translation history</h3>' +
          '<button type="button" class="tr-act" data-role="clearhistory">Clear history</button>' +
        '</div>' +
        '<div data-role="recent"></div>' +
      '</div>' +
      '<p class="tr-note tr-foot">Machine translation can miss slang and local dialects. For important things like medicine, allergies or tickets, double-check with a local. Translations are routed through Tripsyc\'s multi-provider server endpoint.</p>' +
      '<div class="tr-full" data-role="full" hidden><button type="button" class="tr-ico tr-full-x" data-role="fullclose" aria-label="Close">✕</button><p data-role="fulltext"></p></div>';

    function $(role) { return root.querySelector('[data-role="' + role + '"]'); }
    var fromSel = $('from'), toSel = $('to'), stateSel = $('state'), input = $('input'), count = $('count'),
      goBtn = $('go'), statusEl = $('status'), outBox = $('outbox'), outEl = $('output'), outLabel = $('outlabel'),
      providerEl = $('provider'), speakBtn = $('speak'), micBtn = $('mic'), full = $('full'), fullText = $('fulltext');

    var lastOut = '';
    var lastOutLang = toCode;
    var rec = null;
    var requestSeq = 0;
    var isSpeaking = false;
    var activeAudio = null;
    var speechSeq = 0;
    var speech = createSpeechController();

    function say(msg, bad) {
      statusEl.textContent = msg || '';
      statusEl.className = 'tr-status' + (bad ? ' bad' : '');
    }

    function saveLangs() {
      store.from = fromSel.value;
      store.to = toSel.value;
      writeStore(store);
    }

    function setSpeakingUI(active) {
      isSpeaking = active;
      speakBtn.textContent = active ? '⏹ Stop' : '🔊 Listen';
      speakBtn.classList.toggle('is-speaking', active);
    }

    function stopSpeech() {
      speechSeq += 1;
      if (activeAudio) {
        try {
          activeAudio.pause();
          activeAudio.src = '';
        } catch (e) {}
        activeAudio = null;
      }
      if (speech.player) speech.player.cancel();
      else if (window.speechSynthesis) try { window.speechSynthesis.cancel(); } catch (e) {}
      setSpeakingUI(false);
    }

    function findMatchingBrowserVoice(locale) {
      if (!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== 'function') return null;
      var voices = window.speechSynthesis.getVoices() || [];
      var norm = String(locale || '').toLowerCase().replace(/_/g, '-');
      var primary = norm.split('-')[0];
      if (!primary) return null;
      return voices.find(function (v) {
        return String(v.lang || '').toLowerCase().replace(/_/g, '-') === norm;
      }) || voices.find(function (v) {
        return String(v.lang || '').toLowerCase().replace(/_/g, '-').split('-')[0] === primary;
      }) || null;
    }

    function playBrowserFallback(text, targetLang, seq) {
      if (seq !== speechSeq) return;
      var match = findMatchingBrowserVoice(targetLang.v || targetLang.c);
      if (!match || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
        setSpeakingUI(false);
        say('No voice is available for ' + targetLang.n + ' right now. Use "Show full screen" to display the text.', true);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        var u = new window.SpeechSynthesisUtterance(text);
        u.lang = match.lang || targetLang.v || targetLang.c;
        u.voice = match;
        u.rate = 0.92;
        u.onstart = function () {
          if (seq !== speechSeq) return;
          setSpeakingUI(true);
          say('Playing ' + targetLang.n + ' (' + match.name + ')…');
        };
        u.onend = function () {
          if (seq !== speechSeq) return;
          setSpeakingUI(false);
          say('');
        };
        u.onerror = function () {
          if (seq !== speechSeq) return;
          setSpeakingUI(false);
          say('Could not play ' + targetLang.n + ' audio on this device.', true);
        };
        window.speechSynthesis.speak(u);
      } catch (e) {
        setSpeakingUI(false);
        say('Could not start ' + targetLang.n + ' voice playback.', true);
      }
    }

    function addRecent(src, out, f, t, detected) {
      var list = Array.isArray(store.recent) ? store.recent : [];
      var effectiveFrom = f === 'auto' && detected ? detected : f;
      list = list.filter(function (x) { return !(x.src === src && x.f === effectiveFrom && x.t === t); });
      list.unshift({ src: src, out: out, f: effectiveFrom, t: t, at: Date.now() });
      store.recent = list.slice(0, MAX_RECENT);
      writeStore(store);
      renderRecent();
    }

    function renderRecent() {
      var list = Array.isArray(store.recent) ? store.recent : [];
      var box = $('recent'), wrap = $('recentbox');
      wrap.hidden = !list.length;
      box.innerHTML = list.map(function (x, i) {
        var meta = esc(lang(x.f).n) + ' → ' + esc(lang(x.t).n);
        if (x.at) meta += ' · ' + esc(fmtTime(x.at));
        return '<div class="tr-recent-row">' +
          '<button type="button" class="tr-recent" data-recent="' + i + '">' +
            '<small>' + meta + '</small>' +
            '<span>' + esc(x.src) + '</span>' +
            '<b>' + esc(x.out) + '</b>' +
          '</button>' +
          '<button type="button" class="tr-recent-del" data-del-recent="' + i + '" aria-label="Remove history item" title="Remove">✕</button>' +
        '</div>';
      }).join('');
    }

    function updateCount() {
      count.textContent = input.value.length + ' / 1500';
    }

    function run() {
      var text = input.value.trim();
      if (!text) { say('Type or speak something to translate.', true); return; }
      var f = fromSel.value, t = toSel.value;
      if (t === 'auto') { say('Choose a language to translate into.', true); return; }
      if (f === t) { say('Pick two different languages.', true); return; }

      var seq = ++requestSeq;
      stopSpeech();
      goBtn.disabled = true;
      goBtn.textContent = 'Translating…';
      say('Translating via server…');

      translate(text, f, t).then(function (result) {
        if (seq !== requestSeq) return;
        lastOut = result.text;
        lastOutLang = t;
        outEl.textContent = result.text;
        outEl.setAttribute('lang', t);
        outLabel.textContent = 'Translation · ' + lang(t).n;
        providerEl.textContent = (result.provider || 'Tripsyc') + (result.cached ? ' · cached' : '');
        outBox.hidden = false;

        if (f === 'auto' && result.detected) {
          say('Detected ' + lang(result.detected).n + ' · Translation ready.');
        } else {
          say('Translation ready.');
        }
        addRecent(text, result.text, f, t, result.detected);
      }, function (e) {
        if (seq !== requestSeq) return;
        say(e && e.message ? e.message : 'Something went wrong. Please try again.', true);
      }).then(function () {
        if (seq !== requestSeq) return;
        goBtn.disabled = false;
        goBtn.textContent = 'Translate';
      });
    }

    function swap() {
      stopSpeech();
      var f = fromSel.value;
      if (f === 'auto') f = 'en';
      var nextFrom = toSel.value === 'auto' ? 'en' : toSel.value;
      fromSel.value = nextFrom;
      toSel.value = f;
      if (lastOut) {
        input.value = lastOut;
        lastOut = '';
        outBox.hidden = true;
      }
      updateCount();
      saveLangs();
      say('Swapped to ' + lang(fromSel.value).n + ' → ' + lang(toSel.value).n + '.');
    }

    function speak(text, code) {
      if (!text) { say('There is no translated text to play.', true); return; }
      if (isSpeaking) { stopSpeech(); say('Playback stopped.'); return; }
      var targetLang = lang(code);
      var seq = ++speechSeq;
      stopSpeech();
      speechSeq = seq;
      setSpeakingUI(true);
      say('Loading ' + targetLang.n + ' voice…');

      // Primary: reliable server-side multilingual cloud TTS (audio/mpeg)
      var ttsUrl = apiBase() + '/translate/tts?lang=' + encodeURIComponent(targetLang.c) +
        '&text=' + encodeURIComponent(text.slice(0, 600));
      var audio = new Audio(ttsUrl);
      audio.preload = 'auto';
      activeAudio = audio;

      audio.onplaying = function () {
        if (seq !== speechSeq) return;
        setSpeakingUI(true);
        say('Playing ' + targetLang.n + ' audio…');
      };
      audio.onended = function () {
        if (seq !== speechSeq) return;
        activeAudio = null;
        setSpeakingUI(false);
        say('');
      };
      audio.onerror = function () {
        if (seq !== speechSeq) return;
        activeAudio = null;
        // Strict fallback: only use browser speechSynthesis if a matching language voice exists
        playBrowserFallback(text, targetLang, seq);
      };

      var playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(function () {
          if (seq !== speechSeq) return;
          activeAudio = null;
          playBrowserFallback(text, targetLang, seq);
        });
      }
    }

    function listen() {
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        say('Voice input is not supported in this browser. Try Chrome or Edge.', true);
        return;
      }
      if (rec) {
        try { rec.stop(); } catch (e) {}
        return;
      }
      stopSpeech();
      rec = new SR();
      rec.lang = fromSel.value === 'auto' ? (navigator.language || 'en-IN') : (lang(fromSel.value).v || 'en-IN');
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      micBtn.classList.add('live');
      micBtn.setAttribute('aria-pressed', 'true');
      say('Listening in ' + (fromSel.value === 'auto' ? 'your browser language' : lang(fromSel.value).n) + '… tap mic again to stop.');

      var finalTranscript = '';
      rec.onresult = function (e) {
        var interim = '';
        for (var i = e.resultIndex; i < e.results.length; i++) {
          var part = e.results[i][0].transcript;
          if (e.results[i].isFinal) finalTranscript += part;
          else interim += part;
        }
        input.value = (finalTranscript || interim).slice(0, 1500);
        updateCount();
      };
      rec.onerror = function (e) {
        var code = e && e.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          say('Microphone permission was blocked. Allow microphone access in your browser settings.', true);
        } else if (code === 'audio-capture') {
          say('No microphone was found on this device.', true);
        } else if (code === 'no-speech') {
          say('No speech detected. Tap the mic and try speaking closer.', true);
        } else if (code === 'network') {
          say('Network error during voice recognition. Check your connection.', true);
        } else {
          say('Could not hear that. Please try again.', true);
        }
      };
      rec.onend = function () {
        micBtn.classList.remove('live');
        micBtn.setAttribute('aria-pressed', 'false');
        rec = null;
        if (finalTranscript.trim()) {
          input.value = finalTranscript.trim().slice(0, 1500);
          updateCount();
          run();
        }
      };
      try {
        rec.start();
      } catch (err) {
        micBtn.classList.remove('live');
        micBtn.setAttribute('aria-pressed', 'false');
        rec = null;
        say('Could not start voice input. Please try again.', true);
      }
    }

    function copy() {
      if (!lastOut) return;
      var done = function () { say('Copied to clipboard.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lastOut).then(done, function () {
          say('Could not copy automatically. Select the text manually.', true);
        });
      } else {
        say('Could not copy automatically. Select the text manually.', true);
      }
    }

    /* events */
    fromSel.addEventListener('change', saveLangs);
    toSel.addEventListener('change', saveLangs);
    stateSel.addEventListener('change', function () {
      if (!stateSel.value) return;
      toSel.value = stateSel.value;
      if (fromSel.value === toSel.value) fromSel.value = 'en';
      saveLangs();
      say('Translating into ' + lang(toSel.value).n + '.');
    });
    input.addEventListener('input', updateCount);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        e.preventDefault();
        run();
      }
    });

    root.addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t || !root.contains(t)) return;
      var role = t.getAttribute('data-role');
      if (role === 'go') run();
      else if (role === 'swap') swap();
      else if (role === 'mic') listen();
      else if (role === 'clear') {
        requestSeq += 1;
        stopSpeech();
        input.value = '';
        updateCount();
        outBox.hidden = true;
        lastOut = '';
        goBtn.disabled = false;
        goBtn.textContent = 'Translate';
        say('');
        input.focus();
      } else if (role === 'speak') speak(lastOut, lastOutLang || toSel.value);
      else if (role === 'copy') copy();
      else if (role === 'show') {
        fullText.textContent = lastOut;
        fullText.setAttribute('lang', lastOutLang || toSel.value);
        full.hidden = false;
      } else if (role === 'fullclose') full.hidden = true;
      else if (role === 'clearhistory') {
        store.recent = [];
        writeStore(store);
        renderRecent();
        say('Translation history cleared.');
      } else if (t.hasAttribute('data-del-recent')) {
        var delIdx = Number(t.getAttribute('data-del-recent'));
        if (Array.isArray(store.recent)) {
          store.recent.splice(delIdx, 1);
          writeStore(store);
          renderRecent();
        }
      } else if (t.hasAttribute('data-tab')) {
        var idx = t.getAttribute('data-tab');
        [].forEach.call(root.querySelectorAll('.tr-tab'), function (b) { b.classList.toggle('on', b === t); });
        [].forEach.call(root.querySelectorAll('.tr-group'), function (g) { g.classList.toggle('on', g.getAttribute('data-group') === idx); });
      } else if (t.hasAttribute('data-phrase')) {
        if (fromSel.value !== 'en') fromSel.value = 'en';
        if (toSel.value === 'en') toSel.value = 'hi';
        input.value = t.getAttribute('data-phrase');
        updateCount();
        saveLangs();
        run();
      } else if (t.hasAttribute('data-recent')) {
        var item = (store.recent || [])[Number(t.getAttribute('data-recent'))];
        if (!item) return;
        stopSpeech();
        fromSel.value = item.f;
        toSel.value = item.t;
        input.value = item.src;
        lastOut = item.out;
        lastOutLang = item.t;
        outEl.textContent = item.out;
        outEl.setAttribute('lang', item.t);
        outLabel.textContent = 'Translation · ' + lang(item.t).n;
        providerEl.textContent = 'History';
        outBox.hidden = false;
        updateCount();
        saveLangs();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !full.hidden) full.hidden = true;
    });

    if (window.speechSynthesis && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', function () {
        /* keeps device voices warm without disturbing current state */
      });
    }

    renderRecent();
    updateCount();
  }

  window.TripSync = window.TripSync || {};
  window.TripSync.mountTranslator = mount;
  window.TripSync.translateText = function (text, from, to) {
    return translate(text, from, to).then(function (result) { return result.text; });
  };

  function auto() {
    var el = document.getElementById('tr-root');
    if (el) mount(el, {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
})();
