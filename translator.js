/* ==========================================================
   TripSync — translator.js
   Travel translator for talking with people from other states
   and countries. Uses the free MyMemory API (no key needed),
   browser speech APIs for voice in / out, and a built-in
   travel phrasebook. Exposes window.TripSync.mountTranslator.
   ========================================================== */
(function () {
  'use strict';

  /* ---------- load our stylesheet once ---------- */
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
    { c: 'fr', n: 'French', nat: 'Français', v: 'fr-FR' },
    { c: 'es', n: 'Spanish', nat: 'Español', v: 'es-ES' },
    { c: 'de', n: 'German', nat: 'Deutsch', v: 'de-DE' },
    { c: 'ja', n: 'Japanese', nat: '日本語', v: 'ja-JP' },
    { c: 'zh-CN', n: 'Chinese', nat: '中文', v: 'zh-CN' },
    { c: 'ar', n: 'Arabic', nat: 'العربية', v: 'ar-SA' }
  ];
  function lang(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].c === code) return LANGS[i];
    return LANGS[0];
  }

  /* State / region -> main local language */
  var STATE_LANG = [
    ['Andhra Pradesh', 'te'], ['Assam', 'as'], ['Bihar', 'hi'], ['Chhattisgarh', 'hi'], ['Delhi', 'hi'],
    ['Goa', 'mr'], ['Gujarat', 'gu'], ['Haryana', 'hi'], ['Himachal Pradesh', 'hi'], ['Jammu & Kashmir', 'ur'],
    ['Jharkhand', 'hi'], ['Karnataka', 'kn'], ['Kerala', 'ml'], ['Ladakh', 'hi'], ['Madhya Pradesh', 'hi'],
    ['Maharashtra', 'mr'], ['Odisha', 'or'], ['Punjab', 'pa'], ['Rajasthan', 'hi'], ['Sikkim', 'ne'],
    ['Tamil Nadu', 'ta'], ['Telangana', 'te'], ['Uttar Pradesh', 'hi'], ['Uttarakhand', 'hi'], ['West Bengal', 'bn']
  ];

  /* ---------- phrasebook (English source) ---------- */
  var PHRASES = [
    { cat: 'Basics', items: ['Hello', 'Thank you', 'Please', 'Sorry', 'Yes', 'No', 'I do not understand', 'Do you speak English?', 'Please speak slowly'] },
    { cat: 'Getting around', items: ['Where is the bus stand?', 'Where is the railway station?', 'How much is the fare?', 'Please take me to this address', 'Please use the meter', 'Is it far from here?', 'Where is the nearest ATM?'] },
    { cat: 'Food', items: ['I am vegetarian', 'Not too spicy, please', 'Can I have some water?', 'What is a local special dish?', 'The bill, please', 'Is this dish spicy?', 'I am allergic to nuts'] },
    { cat: 'Stay', items: ['Do you have a room available?', 'What is the price per night?', 'Is breakfast included?', 'What time is check-out?', 'Is there Wi-Fi?', 'Please clean the room'] },
    { cat: 'Shopping', items: ['How much does this cost?', 'That is too expensive', 'Can you give a discount?', 'Do you accept UPI?', 'Can I pay by card?'] },
    { cat: 'Emergency', items: ['I need help', 'Please call the police', 'I need a doctor', 'Where is the nearest hospital?', 'I lost my bag', 'I am lost'] }
  ];

  /* ---------- storage ---------- */
  var KEY = 'tripsync_translator_v1';
  function readStore() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === 'object') return s; } catch (e) {}
    return {};
  }
  function writeStore(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  /* ---------- translation (MyMemory) ---------- */
  function chunk(text) {
    var parts = text.match(/[^.!?\n]+[.!?\n]*/g) || [text];
    var out = [], cur = '';
    parts.forEach(function (p) {
      if ((cur + p).length > 450 && cur) { out.push(cur); cur = ''; }
      while (p.length > 450) { out.push(p.slice(0, 450)); p = p.slice(450); }
      cur += p;
    });
    if (cur.trim()) out.push(cur);
    return out;
  }

  function translateGoogle(text, from, to) {
    var u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' +
      encodeURIComponent(from || 'auto') + '&tl=' + encodeURIComponent(to) +
      '&dt=t&q=' + encodeURIComponent(text);
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 15000);
    return fetch(u, ctl ? { signal: ctl.signal } : {}).then(function (r) {
      if (!r.ok) throw new Error('Google translation service responded with ' + r.status + '.');
      return r.json();
    }).then(function (j) {
      if (!j || !Array.isArray(j) || !j[0]) throw new Error('Invalid response from Google Translate.');
      var translated = j[0].map(function (part) {
        return part && part[0] ? part[0] : '';
      }).join('').trim();
      if (!translated) throw new Error('Could not translate that text.');
      return { text: translated, detected: j[2] || '' };
    }).catch(function (e) {
      if (e && e.name === 'AbortError') throw new Error('The translation request timed out.');
      throw e;
    }).finally(function () {
      clearTimeout(timer);
    });
  }

  function translateChunk(text, from, to) {
    var u = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=' + encodeURIComponent(from + '|' + to);
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 12000);
    return fetch(u, ctl ? { signal: ctl.signal } : {}).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('Translation service responded with ' + r.status + '.');
      return r.json();
    }).then(function (j) {
      var status = Number(j.responseStatus);
      var out = j.responseData && j.responseData.translatedText;
      if (status === 429 || /MYMEMORY WARNING/i.test(out || '')) throw new Error('Free daily translation limit reached. Please try again later.');
      if (status !== 200 || !out) throw new Error((j.responseDetails && String(j.responseDetails)) || 'Could not translate that text.');
      return out;
    }).catch(function (e) {
      clearTimeout(timer);
      if (e && e.name === 'AbortError') throw new Error('The request timed out. Check your connection.');
      if (e instanceof TypeError) throw new Error('Could not reach the translation service. Check your internet connection.');
      throw e;
    });
  }

  var translationCache = {};
  function translate(text, from, to) {
    var clean = text.trim();
    var cacheKey = from + '|' + to + '|' + clean;
    if (translationCache[cacheKey]) return Promise.resolve(translationCache[cacheKey]);
    var chunks = chunk(clean);
    return Promise.all(chunks.map(function (c) {
      return translateGoogle(c, from, to).catch(function () {
        return translateChunk(c, from === 'auto' ? 'en' : from, to).then(function (out) {
          return { text: out, detected: from === 'auto' ? '' : from };
        });
      });
    })).then(function (list) {
      var result = {
        text: list.map(function (x) { return x.text; }).join(' ').replace(/\s+/g, ' ').trim(),
        detected: list[0] ? list[0].detected : ''
      };
      translationCache[cacheKey] = result;
      return result;
    });
  }

  /* ---------- helpers ---------- */
  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }
  function langOptions(sel) {
    return LANGS.map(function (l) {
      return '<option value="' + l.c + '"' + (l.c === sel ? ' selected' : '') + '>' + esc(l.n) + ' · ' + esc(l.nat) + '</option>';
    }).join('');
  }

  /* ---------- mount ---------- */
  function mount(root, opts) {
    opts = opts || {};
    if (!root || root.getAttribute('data-tr-mounted')) return;
    root.setAttribute('data-tr-mounted', '1');
    var store = readStore();
    var fromCode = store.from || 'en';
    var toCode = store.to || 'hi';
    if (fromCode === toCode) toCode = fromCode === 'en' ? 'hi' : 'en';

    root.classList.add('tr');
    if (opts.compact) root.classList.add('tr-compact');

    var phraseHtml = PHRASES.map(function (g, i) {
      return '<div class="tr-group' + (i === 0 ? ' on' : '') + '" data-group="' + i + '">' +
        g.items.map(function (p) { return '<button type="button" class="tr-phrase" data-phrase="' + esc(p) + '">' + esc(p) + '</button>'; }).join('') + '</div>';
    }).join('');
    var phraseTabs = PHRASES.map(function (g, i) {
      return '<button type="button" class="tr-tab' + (i === 0 ? ' on' : '') + '" data-tab="' + i + '">' + esc(g.cat) + '</button>';
    }).join('');

    root.innerHTML =
      '<div class="tr-card">' +
        '<label class="tr-state"><span class="label">Travelling to (optional)</span>' +
          '<select data-role="state"><option value="">Pick a state to auto-select its language</option>' +
          STATE_LANG.map(function (s) { return '<option value="' + s[1] + '">' + esc(s[0]) + ' → ' + esc(lang(s[1]).n) + '</option>'; }).join('') +
          '</select></label>' +
        '<div class="tr-langs">' +
          '<label><span class="label">From</span><select data-role="from">' + langOptions(fromCode) + '</select></label>' +
          '<button type="button" class="tr-swap" data-role="swap" title="Swap languages" aria-label="Swap languages">⇄</button>' +
          '<label><span class="label">To</span><select data-role="to">' + langOptions(toCode) + '</select></label>' +
        '</div>' +
        '<div class="tr-inbox">' +
          '<textarea data-role="input" rows="' + (opts.compact ? 3 : 4) + '" maxlength="1500" placeholder="Type what you want to say…" aria-label="Text to translate"></textarea>' +
          '<div class="tr-tools">' +
            '<button type="button" class="tr-ico" data-role="mic" title="Speak instead of typing" aria-label="Voice input">🎤</button>' +
            '<button type="button" class="tr-ico" data-role="clear" title="Clear" aria-label="Clear text">✕</button>' +
            '<span class="tr-count" data-role="count">0 / 1500</span>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn small tr-go" data-role="go">Translate</button>' +
        '<div class="tr-status" data-role="status" role="status" aria-live="polite"></div>' +
        '<div class="tr-out" data-role="outbox" hidden>' +
          '<span class="label" data-role="outlabel">Translation</span>' +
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
        '<h3 class="tr-h">Recent</h3><div data-role="recent"></div>' +
      '</div>' +
      '<p class="tr-note tr-foot">Machine translation can miss slang and local dialects. For important things like medicine, allergies or tickets, double-check with a local. Text you translate is sent to an online translation service.</p>' +
      '<div class="tr-full" data-role="full" hidden><button type="button" class="tr-ico tr-full-x" data-role="fullclose" aria-label="Close">✕</button><p data-role="fulltext"></p></div>';

    function $(role) { return root.querySelector('[data-role="' + role + '"]'); }
    var fromSel = $('from'), toSel = $('to'), stateSel = $('state'), input = $('input'), count = $('count'),
      goBtn = $('go'), statusEl = $('status'), outBox = $('outbox'), outEl = $('output'), outLabel = $('outlabel'),
      micBtn = $('mic'), full = $('full'), fullText = $('fulltext');
    var lastOut = '', rec = null;

    function say(msg, bad) {
      statusEl.textContent = msg || '';
      statusEl.className = 'tr-status' + (bad ? ' bad' : '');
    }
    function saveLangs() { store.from = fromSel.value; store.to = toSel.value; writeStore(store); }

    function addRecent(src, out, f, t) {
      var list = store.recent || [];
      list = list.filter(function (x) { return !(x.src === src && x.f === f && x.t === t); });
      list.unshift({ src: src, out: out, f: f, t: t });
      store.recent = list.slice(0, 8);
      writeStore(store);
      renderRecent();
    }
    function renderRecent() {
      var list = store.recent || [], box = $('recent'), wrap = $('recentbox');
      wrap.hidden = !list.length;
      box.innerHTML = list.map(function (x, i) {
        return '<button type="button" class="tr-recent" data-recent="' + i + '"><small>' + esc(lang(x.f).n) + ' → ' + esc(lang(x.t).n) + '</small>' +
          '<span>' + esc(x.src) + '</span><b>' + esc(x.out) + '</b></button>';
      }).join('');
    }

    function run() {
      var text = input.value.trim();
      if (!text) { say('Type or speak something to translate.', true); return; }
      var f = fromSel.value, t = toSel.value;
      if (t === 'auto') { say('Choose a language to translate into.', true); return; }
      if (f === t) { say('Pick two different languages.', true); return; }
      goBtn.disabled = true; goBtn.textContent = 'Translating…';
      say('');
      translate(text, f, t).then(function (result) {
        lastOut = result.text;
        outEl.textContent = result.text;
        outEl.setAttribute('lang', t);
        outLabel.textContent = 'Translation · ' + lang(t).n;
        outBox.hidden = false;
        if (result.detected) {
          var detected = lang(result.detected);
          if (detected.c === result.detected) say('Detected ' + detected.n + ' · Translation complete.');
          else say('Translation complete.');
        } else {
          say('Translation complete.');
        }
        addRecent(text, result.text, f, t);
      }, function (e) {
        say(e.message || 'Something went wrong. Please try again.', true);
      }).then(function () {
        goBtn.disabled = false; goBtn.textContent = 'Translate';
      });
    }

    function swap() {
      var f = fromSel.value;
      if (f === 'auto') f = 'en';
      fromSel.value = toSel.value === 'auto' ? 'en' : toSel.value;
      toSel.value = f;
      if (lastOut) { input.value = lastOut; lastOut = ''; outBox.hidden = true; }
      updateCount(); saveLangs();
    }
    function updateCount() { count.textContent = input.value.length + ' / 1500'; }

    function speak(text, code) {
      if (!('speechSynthesis' in window)) { say('Your browser cannot read text aloud.', true); return; }
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = lang(code).v;
      u.rate = 0.9;
      var voices = window.speechSynthesis.getVoices();
      if (voices.length && !voices.some(function (v) { return v.lang.toLowerCase().indexOf(u.lang.slice(0, 2).toLowerCase()) === 0; })) {
        say('This device has no ' + lang(code).n + ' voice installed, so audio may not play. Use "Show full screen" instead.', true);
      }
      window.speechSynthesis.speak(u);
    }

    function listen() {
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { say('Voice input is not supported in this browser. Try Chrome or Edge.', true); return; }
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = fromSel.value === 'auto' ? (navigator.language || 'en-IN') : lang(fromSel.value).v;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      micBtn.classList.add('live');
      say('Listening in ' + lang(fromSel.value).n + '…');
      rec.onresult = function (e) {
        input.value = e.results[0][0].transcript;
        updateCount();
        run();
      };
      rec.onerror = function (e) {
        say(e.error === 'not-allowed' ? 'Microphone permission was blocked.' : 'Could not hear that. Please try again.', true);
      };
      rec.onend = function () { micBtn.classList.remove('live'); rec = null; };
      try { rec.start(); } catch (err) { micBtn.classList.remove('live'); rec = null; }
    }

    function copy() {
      if (!lastOut) return;
      var done = function () { say('Copied to clipboard.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lastOut).then(done, function () { say('Could not copy. Select the text manually.', true); });
      else say('Could not copy. Select the text manually.', true);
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
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) { e.preventDefault(); run(); }
    });

    root.addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t || !root.contains(t)) return;
      var role = t.getAttribute('data-role');
      if (role === 'go') run();
      else if (role === 'swap') swap();
      else if (role === 'mic') listen();
      else if (role === 'clear') { input.value = ''; updateCount(); outBox.hidden = true; lastOut = ''; say(''); input.focus(); }
      else if (role === 'speak') speak(lastOut, toSel.value);
      else if (role === 'copy') copy();
      else if (role === 'show') { fullText.textContent = lastOut; fullText.setAttribute('lang', toSel.value); full.hidden = false; }
      else if (role === 'fullclose') full.hidden = true;
      else if (t.hasAttribute('data-tab')) {
        var idx = t.getAttribute('data-tab');
        [].forEach.call(root.querySelectorAll('.tr-tab'), function (b) { b.classList.toggle('on', b === t); });
        [].forEach.call(root.querySelectorAll('.tr-group'), function (g) { g.classList.toggle('on', g.getAttribute('data-group') === idx); });
      } else if (t.hasAttribute('data-phrase')) {
        if (fromSel.value !== 'en') fromSel.value = 'en';
        if (toSel.value === 'en') toSel.value = 'hi';
        input.value = t.getAttribute('data-phrase');
        updateCount(); saveLangs(); run();
      } else if (t.hasAttribute('data-recent')) {
        var item = (store.recent || [])[Number(t.getAttribute('data-recent'))];
        if (!item) return;
        fromSel.value = item.f; toSel.value = item.t; input.value = item.src;
        lastOut = item.out; outEl.textContent = item.out; outEl.setAttribute('lang', item.t);
        outLabel.textContent = 'Translation · ' + lang(item.t).n; outBox.hidden = false;
        updateCount(); saveLangs();
      }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !full.hidden) full.hidden = true; });

    renderRecent();
    updateCount();
  }

  window.TripSync = window.TripSync || {};
  window.TripSync.mountTranslator = mount;
  window.TripSync.translateText = function (text, from, to) {
    return translate(text, from, to).then(function (result) { return result.text; });
  };

  /* auto-mount on the standalone translator page */
  function auto() {
    var el = document.getElementById('tr-root');
    if (el) mount(el, {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
})();
