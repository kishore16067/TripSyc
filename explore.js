/* Tripsyc Explore: India + international discovery, filters, search, and destination matching.
   Data: data/india.js + data/world.js. Live photos/summaries/coordinates: Wikipedia API (no key needed). */
(function () {
  'use strict';

  var root = document.getElementById('xp-root');
  var crumbs = document.getElementById('xp-crumbs');
  var searchBox = document.getElementById('xp-q');
  var clearBtn = document.getElementById('xp-clear');
  var API_BASE = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  if (!root) return;

  /* ---------- constants ---------- */
  var PAGE_SIZE = 12;
  var CATS = [
    ['H', 'Hill Stations', '⛰️'], ['B', 'Beaches', '🏖️'], ['M', 'Mountains', '🏔️'], ['A', 'Adventure', '🧗'],
    ['T', 'Historical Places', '🏛️'], ['S', 'Temples & Spiritual', '🛕'], ['W', 'Wildlife & Nature', '🐅'],
    ['F', 'Waterfalls', '💦'], ['R', 'Romantic', '💞'], ['Y', 'Family Trips', '👨‍👩‍👧'],
    ['G', 'Weekend Getaways', '🚗'], ['K', 'Trekking & Camping', '⛺'], ['O', 'Honeymoon', '💍']
  ];
  var CAT = {};
  CATS.forEach(function (c) { CAT[c[0]] = { label: c[1], icon: c[2] }; });

  var SEASONS = {
    winter: { label: 'Winter (Dec–Feb)', m: [12, 1, 2] },
    summer: { label: 'Summer (Mar–May)', m: [3, 4, 5] },
    monsoon: { label: 'Monsoon (Jun–Sep)', m: [6, 7, 8, 9] },
    autumn: { label: 'Autumn (Oct–Nov)', m: [10, 11] }
  };
  /* indicative cost per person per day in INR, excluding flights */
  var COST = { india: { 1: [1500, 3000], 2: [2500, 5000], 3: [5000, 10000] }, world: { 1: [3500, 6500], 2: [6500, 12000], 3: [12000, 25000] } };
  var TIER_NAME = { 1: 'Budget-friendly', 2: 'Mid-range', 3: 'Premium' };
  var TIER_STYLE = { 1: 'backpacker', 2: 'comfort', 3: 'luxe' };
  var MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

  /* generic, category-level guidance (not destination-specific facts) */
  var TAG_INFO = {
    H: { d: ['Scenic viewpoints and sunrise points', 'Easy nature walks and tea/coffee estate visits', 'Local markets and cafes'], t: 'Carry light layers; hill roads can be slow in rain.' },
    B: { d: ['Beach time and sunset walks', 'Water sports where available', 'Local seafood and shacks'], t: 'Check sea conditions and flag warnings before swimming.' },
    M: { d: ['Viewpoints and high passes', 'Photography at sunrise/sunset', 'Day hikes'], t: 'Acclimatise on arrival and carry sun protection.' },
    A: { d: ['Guided adventure activities (rafting, diving, paragliding, safaris)', 'Local guided excursions'], t: 'Use licensed operators and check safety gear.' },
    T: { d: ['Guided heritage walks', 'Museums and monuments', 'Local food streets'], t: 'Start early to beat crowds and heat; check opening days.' },
    S: { d: ['Temple, monastery or shrine visits', 'Evening rituals and aarti where held', 'Local markets'], t: 'Dress modestly and check photography rules.' },
    W: { d: ['Safari or guided nature walks', 'Birdwatching', 'Visit interpretation centres'], t: 'Book safaris and permits ahead; follow park rules.' },
    F: { d: ['Waterfall viewpoints and short walks', 'Photography', 'Picnic spots nearby'], t: 'Best after the rains; take care on wet rocks.' },
    R: { d: ['Sunset spots and scenic cafes', 'Slow walks and boat rides', 'Couple-friendly stays'], t: 'Book scenic stays early in peak season.' },
    Y: { d: ['Parks, zoos and family attractions', 'Easy sightseeing', 'Kid-friendly food'], t: 'Plan shorter days with breaks for children.' },
    G: { d: ['Relaxed sightseeing', 'Local food and markets', 'Short nature stops'], t: 'Book weekends early; go off-peak for fewer crowds.' },
    K: { d: ['Guided or self-guided treks', 'Campsites and night skies', 'Village stays'], t: 'Check trail conditions, permits and weather; pack light and carry water.' },
    O: { d: ['Private scenic stays', 'Candlelight dinners and sunsets', 'Spa and leisure time'], t: 'Look for honeymoon packages and book well ahead.' }
  };

  /* ---------- dataset index ---------- */
  var REGIONS = [], DESTS = [], INDIA_MAP = {}, WORLD_MAP = {}, CONTINENTS = [];

  function months(best) {
    var set = {}, re = /([A-Z][a-z]{2})(?:\s*[–-]\s*([A-Z][a-z]{2}))?/g, m;
    var clean = String(best || '').replace(/\([^)]*\)/g, '');
    while ((m = re.exec(clean))) {
      var a = MON[m[1]], b = m[2] ? MON[m[2]] : a;
      if (!a || !b) continue;
      var x = a; set[x] = 1;
      while (x !== b) { x = x % 12 + 1; set[x] = 1; }
    }
    return set;
  }
  function suggestDays(tags) {
    if (tags.indexOf('G') > -1) return [2, 3];
    if (/[KAM]/.test(tags)) return [3, 5];
    if (tags.indexOf('B') > -1) return [3, 5];
    if (/[TS]/.test(tags)) return [2, 3];
    return [3, 4];
  }
  function flag(code) {
    if (!code || code.length !== 2) return '🌍';
    return String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1));
  }
  function addRegion(r, extra) {
    r.months = months(r.best);
    r.dests = [];
    r.cost = (r.mode === 'india' ? COST.india : COST.world)[r.tier];
    r.slug = r.name;
    r.dests = r.d.split('|').map(function (s) {
      var i = s.lastIndexOf(':');
      var name = s.slice(0, i).trim(), tags = s.slice(i + 1).trim();
      var d = { id: r.mode + '|' + r.name + '|' + name, name: name, tags: tags, region: r, days: suggestDays(tags) };
      DESTS.push(d);
      return d;
    });
    REGIONS.push(r);
  }
  (window.TS_INDIA || []).forEach(function (s) {
    var r = { name: s.n, mode: 'india', kind: s.ut ? 'Union Territory' : 'State', best: s.best, tier: s.tier, note: s.note, d: s.d, icon: s.ut ? '🏝️' : '📍', cont: 'India' };
    addRegion(r); INDIA_MAP[r.name] = r;
  });
  (window.TS_WORLD || []).forEach(function (g) {
    var list = [];
    g.countries.forEach(function (c) {
      var r = { name: c.n, mode: 'world', kind: 'Country', best: c.best, tier: c.tier, code: c.c, d: c.d, icon: flag(c.c), cont: g.cont };
      addRegion(r); WORLD_MAP[r.name] = r; list.push(r);
    });
    CONTINENTS.push({ name: g.cont, countries: list });
  });
  var CONT_ICON = { 'Asia': '🌏', 'Europe': '🏰', 'North America': '🗽', 'South America': '🌎', 'Africa': '🦁', 'Australia and Oceania': '🦘' };

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function link() { return '#' + Array.prototype.map.call(arguments, encodeURIComponent).join('/'); }
  function inr(n) { return '₹' + Math.round(n).toLocaleString('en-IN'); }
  function destLink(d) { return d.region.mode === 'india' ? link('india', d.region.name, d.name) : link('world', d.region.cont, d.region.name, d.name); }
  function regionLink(r) { return r.mode === 'india' ? link('india', r.name) : link('world', r.cont, r.name); }
  function spin(msg) { return '<div class="xp-spin"><i></i><span>' + esc(msg || 'Loading…') + '</span></div>'; }
  function errBox(msg, act) { return '<div class="xp-error"><b>Something went wrong.</b><br>' + esc(msg) + '<br><button class="xp-btn" data-act="' + act + '">Try again</button></div>'; }
  function tagLabels(tags, n) { return tags.split('').slice(0, n || 3).map(function (t) { return '<span class="xp-tag">' + CAT[t].icon + ' ' + esc(CAT[t].label) + '</span>'; }).join(''); }
  function seasonFits(r, key) { return SEASONS[key].m.some(function (m) { return r.months[m]; }); }
  function destCost(d, days) {
    var c = d.region.cost, n = days || d.days[0];
    return [c[0] * n, c[1] * n];
  }
  function planUrl(d, p) {
    p = p || {};
    var days = p.days || d.days[0], c = d.region.cost, mid = (c[0] + c[1]) / 2;
    var q = new URLSearchParams();
    q.set('name', d.name + ' trip');
    q.set('to', d.name + ', ' + d.region.name);
    if (p.from) q.set('from', p.from);
    q.set('size', p.people || 2);
    q.set('budget', Math.round(mid * days));
    q.set('tier', TIER_STYLE[d.region.tier]);
    var moodMap = { B: 'beach', O: 'beach', H: 'mountains', M: 'mountains', K: 'mountains', T: 'heritage', S: 'heritage', A: 'adventure', W: 'adventure', R: 'chill', G: 'chill', Y: 'chill', F: 'mountains' };
    var moods = [];
    d.tags.split('').forEach(function (t) { if (moodMap[t] && moods.indexOf(moodMap[t]) < 0) moods.push(moodMap[t]); });
    if (moods.length) q.set('moods', moods.join(','));
    return 'create-trip.html?' + q.toString();
  }
  function haversine(a, b, c, d) {
    var R = 6371, r = Math.PI / 180, dLat = (c - a) * r, dLon = (d - b) * r;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  /* ---------- Wikipedia (live data) ---------- */
  function fetchJSON(u, ms) {
    return new Promise(function (resolve, reject) {
      var ctl = window.AbortController ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) ctl.abort(); reject(new Error('The request timed out. Check your connection.')); }, ms || 12000);
      fetch(u, ctl ? { signal: ctl.signal } : {}).then(function (r) {
        if (!r.ok) throw new Error('Server responded with ' + r.status);
        return r.json();
      }).then(function (j) { clearTimeout(t); resolve(j); }).catch(function (e) { clearTimeout(t); reject(e.name === 'AbortError' ? new Error('The request timed out.') : e); });
    });
  }
  function api(params) {
    var u = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&' + Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return fetchJSON(u);
  }
  function resolver(q) {
    var norm = {}, red = {}, byT = {};
    if (!q || !q.pages) return function () { return null; };
    (q.normalized || []).forEach(function (n) { norm[n.from] = n.to; });
    (q.redirects || []).forEach(function (r) { red[r.from] = r.to; });
    Object.keys(q.pages).forEach(function (id) { byT[q.pages[id].title] = q.pages[id]; });
    return function (t) { var x = norm[t] || t; x = red[x] || x; return byT[x] || null; };
  }
  function usable(p) { return p && p.missing === undefined && !(p.pageprops && p.pageprops.disambiguation !== undefined); }

  var metaCache = {};
  function batchMeta(list) {
    return api({ action: 'query', redirects: 1, prop: 'pageimages|coordinates|pageprops', piprop: 'thumbnail', pithumbsize: 600, ppprop: 'disambiguation', colimit: 'max', titles: list.map(function (x) { return x.t; }).join('|') })
      .then(function (j) {
        var get = resolver(j.query), miss = [];
        list.forEach(function (x) {
          var p = get(x.t);
          if (!usable(p)) { miss.push(x.d); return; }
          var c = p.coordinates && p.coordinates[0];
          metaCache[x.d.id] = { thumb: p.thumbnail && p.thumbnail.source, lat: c && c.lat, lon: c && c.lon, title: p.title };
        });
        return miss;
      });
  }
  function loadMeta(dests) {
    var need = dests.filter(function (d) { return !metaCache[d.id]; });
    if (!need.length) return Promise.resolve();
    var chunks = [];
    for (var i = 0; i < need.length; i += 40) chunks.push(need.slice(i, i + 40));
    return Promise.all(chunks.map(function (ch) {
      return batchMeta(ch.map(function (d) { return { d: d, t: d.name }; })).then(function (miss) {
        return miss.length ? batchMeta(miss.map(function (d) { return { d: d, t: d.name + ', ' + d.region.name }; })) : [];
      }).then(function () { ch.forEach(function (d) { if (!metaCache[d.id]) metaCache[d.id] = {}; }); });
    })).catch(function () { /* images are optional: cards keep their gradient */ });
  }
  function applyImages(scope) {
    Array.prototype.forEach.call((scope || root).querySelectorAll('[data-img]'), function (el) {
      var m = metaCache[el.getAttribute('data-img')];
      if (m && m.thumb) { el.style.backgroundImage = 'url("' + m.thumb.replace(/"/g, '%22') + '")'; el.setAttribute('role', 'img'); }
    });
  }
  function wikiDetail(d) {
    var tries = [d.name, d.name + ', ' + d.region.name];
    function fmt(p) {
      var c = p.coordinates && p.coordinates[0];
      return { title: p.title, extract: p.extract, img: p.thumbnail && p.thumbnail.source, lat: c && c.lat, lon: c && c.lon, url: p.fullurl };
    }
    function attempt(i) {
      if (i >= tries.length) return fallback();
      return api({ action: 'query', redirects: 1, prop: 'extracts|pageimages|coordinates|pageprops|info', exintro: 1, explaintext: 1, exsentences: 6, piprop: 'thumbnail', pithumbsize: 1200, ppprop: 'disambiguation', inprop: 'url', titles: tries[i] })
        .then(function (j) {
          var p = resolver(j.query)(tries[i]);
          return usable(p) && p.extract ? fmt(p) : attempt(i + 1);
        });
    }
    function fallback() {
      return api({ action: 'query', generator: 'search', gsrsearch: d.name + ' ' + d.region.name, gsrlimit: 1, prop: 'extracts|pageimages|coordinates|info', exintro: 1, explaintext: 1, exsentences: 6, piprop: 'thumbnail', pithumbsize: 1200, inprop: 'url' })
        .then(function (j) {
          var pg = j.query && j.query.pages, p = pg && pg[Object.keys(pg)[0]];
          return p && p.extract ? fmt(p) : null;
        });
    }
    return attempt(0);
  }
  function wikiNearby(lat, lon, self) {
    return api({ action: 'query', list: 'geosearch', gscoord: lat + '|' + lon, gsradius: 20000, gslimit: 16 })
      .then(function (j) { return ((j.query && j.query.geosearch) || []).filter(function (x) { return x.title !== self; }).slice(0, 12); });
  }
  var originCache = {};
  function geocode(text) {
    var k = text.toLowerCase();
    if (originCache[k]) return Promise.resolve(originCache[k]);
    return api({ action: 'query', generator: 'search', gsrsearch: text, gsrlimit: 1, prop: 'coordinates' }).then(function (j) {
      var pg = j.query && j.query.pages, p = pg && pg[Object.keys(pg)[0]], c = p && p.coordinates && p.coordinates[0];
      if (!c) throw new Error('Could not find "' + text + '" to measure distance from.');
      originCache[k] = { lat: c.lat, lon: c.lon };
      return originCache[k];
    });
  }


  /* ---------- Stays (OpenStreetMap Overpass, live) + on-device reviews ---------- */
  var STAY_TYPES = { hotel: 'Hotel', hostel: 'Hostel', guest_house: 'Guest house', resort: 'Resort', motel: 'Motel', apartment: 'Apartment', chalet: 'Chalet' };
  var STAY_GROUPS = { all: null, hotel: ['hotel', 'motel'], hostel: ['hostel'], guest: ['guest_house', 'apartment', 'chalet'], resort: ['resort'] };
  var STAY_FILTERS = [['all', 'All'], ['hotel', 'Hotels'], ['hostel', 'Hostels'], ['guest', 'Guest houses'], ['resort', 'Resorts']];
  var REV_KEY = 'tripsync_reviews_v1';
  function readReviews() { try { var r = JSON.parse(localStorage.getItem(REV_KEY)); if (r && typeof r === 'object') return r; } catch (e) {} return {}; }
  function writeReviews(r) { try { localStorage.setItem(REV_KEY, JSON.stringify(r)); } catch (e) {} }
  function cleanSite(u) {
    u = String(u || '').trim();
    if (/^www\./i.test(u)) u = 'https://' + u;
    return /^https?:\/\//i.test(u) ? u : '';
  }
  function cleanPhone(p) { return String(p || '').replace(/[^\d+]/g, ''); }
  var OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  function parseStays(j) {
    return (j.elements || []).map(function (e) {
      var t = e.tags || {}, c = e.center || e;
      return {
        id: 'osm' + e.type + e.id, name: t.name, type: t.tourism, stars: parseInt(t.stars, 10) || 0,
        phone: String(t.phone || t['contact:phone'] || t['contact:mobile'] || '').split(';')[0].trim(),
        website: cleanSite(t.website || t['contact:website']),
        addr: [t['addr:street'], t['addr:city'] || t['addr:suburb']].filter(Boolean).join(', '),
        lat: c.lat, lon: c.lon
      };
    }).filter(function (s) { return s.name && STAY_TYPES[s.type]; });
  }
  function overpassTry(q, i) {
    if (i >= OVERPASS.length) return Promise.reject(new Error('All stay servers are busy right now.'));
    return fetchJSON(OVERPASS[i] + '?data=' + encodeURIComponent(q), 25000).then(parseStays).catch(function () { return overpassTry(q, i + 1); });
  }
  function overpassStays(lat, lon, radius) {
    var q = '[out:json][timeout:25];nwr["tourism"~"^(hotel|hostel|guest_house|resort|motel|apartment|chalet)$"]["name"](around:' + radius + ',' + lat + ',' + lon + ');out center tags 120;';
    return overpassTry(q, 0);
  }
  /* last resort: Nominatim place search by name (no phone numbers, but real stays) */
  function nominatimStays(place) {
    var types = { hotel: 'hotel', hostel: 'hostel', guest_house: 'guest house', resort: 'resort' };
    return Promise.all(Object.keys(types).map(function (k) {
      return fetchJSON('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&addressdetails=1&extratags=1&q=' + encodeURIComponent(types[k] + ' in ' + place), 15000).then(function (arr) {
        return (arr || []).filter(function (x) { return x.name; }).map(function (x) {
          var t = x.extratags || {}, a = x.address || {};
          return { id: 'nom' + x.osm_type + x.osm_id, name: x.name, type: k, stars: parseInt(t.stars, 10) || 0,
            phone: String(t.phone || t['contact:phone'] || '').split(';')[0].trim(), website: cleanSite(t.website || t['contact:website']),
            addr: [a.road, a.suburb || a.city || a.town || a.village].filter(Boolean).join(', '), lat: Number(x.lat), lon: Number(x.lon) };
        });
      }).catch(function () { return []; });
    })).then(function (groups) {
      var seen = {}, out = [];
      groups.forEach(function (g) { g.forEach(function (s) { if (!seen[s.id]) { seen[s.id] = 1; out.push(s); } }); });
      return out;
    });
  }
  function wikiStays(lat, lon, place) {
    return overpassStays(lat, lon, 10000).then(function (l) {
      return l.length >= 3 ? l : overpassStays(lat, lon, 30000);
    }).catch(function () { return []; }).then(function (l) {
      return l.length ? l : nominatimStays(place);
    });
  }
  function rankStays(list, tier) {
    var pref = tier === 1 ? ['hostel', 'guest_house'] : tier === 3 ? ['resort', 'hotel'] : ['hotel', 'guest_house', 'resort'];
    list.forEach(function (s) {
      s.score = (pref.indexOf(s.type) > -1 ? 3 : 0) + (s.phone ? 2 : 0) + (s.website ? 1 : 0) + (tier === 3 ? s.stars : 0) + Math.random() * 0.3;
    });
    return list.sort(function (a, b) { return b.score - a.score; });
  }
  function revStats(rev, id) {
    var l = rev[id] || [];
    if (!l.length) return null;
    return { n: l.length, avg: l.reduce(function (a, x) { return a + x.rating; }, 0) / l.length };
  }
  function starStr(n) { n = Math.round(n); return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }
  function renderStays(box, st) {
    var rev = readReviews(), g = STAY_GROUPS[st.filter];
    var items = st.list.filter(function (s) { return !g || g.indexOf(s.type) > -1; }).slice(0, 12);
    var gmaps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('hotels in ' + st.d.name + ', ' + st.r.name);
    var html = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3>Where to stay in ' + esc(st.d.name) + '</h3>' +
      '<a class="xp-btn primary" style="flex:0 1 auto" href="stays.html?destination=' + encodeURIComponent(st.d.name) + '">Open Find Stays (compare &amp; save) →</a></div>' +
      '<p class="xp-meta">Real places within 10 km, from OpenStreetMap. Contact numbers appear only when the property has listed one. Always confirm details and prices with the stay before booking.</p>' +
      '<div class="xp-chips" style="margin:10px 0">' + STAY_FILTERS.map(function (f) { return '<button type="button" class="xp-chip' + (st.filter === f[0] ? ' on' : '') + '" data-stayf="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>';
    if (!items.length) {
      html += '<div class="xp-empty">No ' + (st.filter === 'all' ? 'stays' : 'stays of this type') + ' listed here. <a target="_blank" rel="noopener" href="' + gmaps + '">Search stays on Google Maps ↗</a></div>';
    } else {
      html += '<div class="xp-stay-list">' + items.map(function (s) {
        var stat = revStats(rev, s.id), list = (rev[s.id] || []).slice().reverse().slice(0, 3);
        var q = encodeURIComponent(s.name + ' ' + st.d.name + ' ' + st.r.name);
        return '<article class="xp-stay"><div class="xp-stay-top"><div><b>' + esc(s.name) + '</b>' +
          '<div class="xp-tags" style="margin-top:4px"><span class="xp-tag">' + esc(STAY_TYPES[s.type]) + '</span>' + (s.stars ? '<span class="xp-tag">' + s.stars + '★ rated</span>' : '') + '</div></div>' +
          '<div class="xp-stay-rate">' + (stat ? '<b>' + starStr(stat.avg) + '</b><small>' + stat.avg.toFixed(1) + ' · ' + stat.n + ' review' + (stat.n > 1 ? 's' : '') + '</small>' : '<small>No reviews yet</small>') + '</div></div>' +
          (s.addr ? '<div class="xp-meta">📍 ' + esc(s.addr) + '</div>' : '') +
          '<div class="xp-meta">📞 ' + (s.phone ? '<a href="tel:' + esc(cleanPhone(s.phone)) + '">' + esc(s.phone) + '</a> <small>(contact / owner number as listed)</small>' : 'Number not listed. Try the website or Google Maps.') + '</div>' +
          '<div class="xp-stay-links">' + (s.website ? '<a class="xp-btn" target="_blank" rel="noopener" href="' + esc(s.website) + '">Website ↗</a>' : '') +
          '<a class="xp-btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + q + '">Map &amp; Google reviews ↗</a></div>' +
          (list.length ? '<div class="xp-revs">' + list.map(function (x) { return '<div class="xp-rev"><b>' + starStr(x.rating) + '</b> ' + esc(x.name || 'Traveller') + (x.text ? ': ' + esc(x.text) : '') + '</div>'; }).join('') + '</div>' : '') +
          '<details class="xp-revform"><summary>Rate &amp; review this stay</summary><form data-sid="' + esc(s.id) + '">' +
          '<label>Your name <input name="name" maxlength="40" placeholder="Optional"></label>' +
          '<label>Rating <select name="rating"><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Okay</option><option value="2">2 - Poor</option><option value="1">1 - Bad</option></select></label>' +
          '<label>Review <textarea name="text" maxlength="300" rows="2" placeholder="What was it like?"></textarea></label>' +
          '<button class="xp-btn primary" type="submit">Save review</button></form></details></article>';
      }).join('') + '</div><p class="xp-meta" style="margin-top:10px">Reviews written here are saved on this device only.</p>';
    }
    box.innerHTML = html;
  }
  function initStays(d, r, w, box) {
    if (!box) return;
    var gmaps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('hotels in ' + d.name + ', ' + r.name);
    var st = { d: d, r: r, list: [], filter: 'all' };
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-stayf]');
      if (b) { st.filter = b.getAttribute('data-stayf'); renderStays(box, st); }
    });
    box.addEventListener('submit', function (e) {
      var f = e.target.closest('form[data-sid]');
      if (!f) return;
      e.preventDefault();
      var rev = readReviews(), id = f.getAttribute('data-sid');
      (rev[id] = rev[id] || []).push({ name: f.elements['name'].value.trim(), rating: Number(f.elements['rating'].value) || 5, text: f.elements['text'].value.trim(), at: Date.now() });
      writeReviews(rev);
      renderStays(box, st);
    });
    var hasC = w && w.lat != null;
    (hasC ? wikiStays(w.lat, w.lon, d.name + ', ' + r.name) : nominatimStays(d.name + ', ' + r.name)).then(function (list) {
      st.list = rankStays(list, r.tier);
      renderStays(box, st);
    }).catch(function () {
      box.innerHTML = '<h3>Where to stay in ' + esc(d.name) + '</h3><div class="xp-error">Could not load stays right now. <button class="xp-btn" type="button" id="xp-stay-retry">Try again</button> or <a target="_blank" rel="noopener" href="' + gmaps + '">search on Google Maps ↗</a></div>';
      var rb = document.getElementById('xp-stay-retry');
      if (rb) rb.addEventListener('click', function () { box.innerHTML = '<h3>Where to stay in ' + esc(d.name) + '</h3><p class="xp-meta">Finding stays…</p>'; (hasC ? wikiStays(w.lat, w.lon, d.name + ', ' + r.name) : nominatimStays(d.name + ', ' + r.name)).then(function (l) { st.list = rankStays(l, r.tier); renderStays(box, st); }).catch(function () { box.innerHTML = '<div class="xp-error">Still could not load stays. <a target="_blank" rel="noopener" href="' + gmaps + '">Search on Google Maps ↗</a></div>'; }); });
    });
  }

  /* ---------- state ---------- */
  var F = { cat: '', budget: '', days: '', weather: '', season: '', dom: '', from: '', dist: '' };
  var S = { page: 1 };
  var lastRender = null;

  function setCrumbs(parts) {
    var html = '<a href="#">Travel Planner</a>';
    parts.forEach(function (p) { html += '<span class="sep">›</span>' + (p.href ? '<a href="' + p.href + '">' + esc(p.label) + '</a>' : '<span>' + esc(p.label) + '</span>'); });
    crumbs.innerHTML = html;
  }

  /* ---------- components ---------- */
  function Tile(href, icon, title, sub) {
    return '<a class="xp-tile" href="' + href + '"><span class="ic">' + icon + '</span><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</a>';
  }
  function DestCard(d, opts) {
    opts = opts || {};
    var dayTxt = d.days[0] === d.days[1] ? d.days[0] + ' days' : d.days[0] + '–' + d.days[1] + ' days';
    var cost = destCost(d);
    return '<article class="xp-card">' +
      '<div class="xp-img g-' + d.tags.charAt(0) + '" data-img="' + esc(d.id) + '">' +
        (opts.match ? '<span class="match">' + esc(opts.match) + '</span>' : '') +
        (opts.dist != null ? '<span class="dist">≈ ' + Math.round(opts.dist) + ' km</span>' : '') +
        '<span class="where">' + d.region.icon + ' ' + esc(d.region.name) + '</span></div>' +
      '<div class="xp-body"><h3>' + esc(d.name) + '</h3>' +
        '<div class="xp-tags">' + tagLabels(d.tags, 3) + '</div>' +
        '<div class="xp-meta">Suggested ' + dayTxt + ' · ≈ ' + inr(cost[0]) + '–' + inr(cost[1]) + ' per person</div>' +
        (opts.why ? '<div class="xp-why">' + esc(opts.why) + '</div>' : '') +
        '<div class="xp-actions"><a class="xp-btn" href="' + destLink(d) + '">View details</a>' +
        '<button class="xp-btn" type="button" data-save-destination="' + esc(d.id) + '">Save</button>' +
        '<a class="xp-btn primary" href="' + planUrl(d, opts.plan) + '">Plan trip</a></div></div></article>';
  }
  function Pager(total, page) {
    var pages = Math.ceil(total / PAGE_SIZE);
    if (pages <= 1) return '';
    var html = '<div class="xp-pager" role="navigation" aria-label="Pagination"><button data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>‹ Prev</button>';
    var from = Math.max(1, page - 2), to = Math.min(pages, page + 2);
    if (from > 1) html += '<button data-page="1">1</button>' + (from > 2 ? '<button disabled>…</button>' : '');
    for (var i = from; i <= to; i++) html += '<button data-page="' + i + '"' + (i === page ? ' class="on"' : '') + '>' + i + '</button>';
    if (to < pages) html += (to < pages - 1 ? '<button disabled>…</button>' : '') + '<button data-page="' + pages + '">' + pages + '</button>';
    return html + '<button data-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>Next ›</button></div>';
  }
  function opt(v, label, cur) { return '<option value="' + v + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + label + '</option>'; }
  function FilterBar(o) {
    o = o || {};
    var chips = '<div class="xp-chips" role="group" aria-label="Categories"><button class="xp-chip' + (F.cat ? '' : ' on') + '" data-cat="">All</button>' +
      CATS.map(function (c) { return '<button class="xp-chip' + (F.cat === c[0] ? ' on' : '') + '" data-cat="' + c[0] + '">' + c[2] + ' ' + c[1] + '</button>'; }).join('') + '</div>';
    var f = '<div class="xp-filters">' +
      '<label>Budget<select data-f="budget">' + opt('', 'Any budget', F.budget) + opt(1, 'Budget-friendly', F.budget) + opt(2, 'Mid-range', F.budget) + opt(3, 'Premium', F.budget) + '</select></label>' +
      '<label>Days available<select data-f="days">' + opt('', 'Any', F.days) + opt(2, 'Up to 2 days', F.days) + opt(4, 'Up to 4 days', F.days) + opt(7, 'Up to 7 days', F.days) + '</select></label>' +
      '<label>Weather<select data-f="weather">' + opt('', 'Any', F.weather) + opt('cool', 'Cool / mountain', F.weather) + opt('warm', 'Warm / coastal', F.weather) + '</select></label>' +
      '<label>Travel season<select data-f="season">' + opt('', 'Any season', F.season) + Object.keys(SEASONS).map(function (k) { return opt(k, SEASONS[k].label, F.season); }).join('') + '</select></label>';
    if (o.dom) f += '<label>Domestic / International<select data-f="dom">' + opt('', 'Both', F.dom) + opt('india', 'India (domestic)', F.dom) + opt('world', 'International', F.dom) + '</select></label>';
    if (o.distance) f += '<label>Travelling from<input data-f="from" type="text" value="' + esc(F.from) + '" placeholder="e.g. Chennai"></label>' +
      '<label>Distance<select data-f="dist">' + opt('', 'Any distance', F.dist) + opt(150, 'Within 150 km', F.dist) + opt(300, 'Within 300 km', F.dist) + opt(600, 'Within 600 km', F.dist) + opt(1500, 'Within 1,500 km', F.dist) + '</select></label>';
    return chips + f + '<button class="reset" data-act="reset">Reset filters</button></div>';
  }
  function passes(d) {
    var r = d.region;
    if (F.cat && d.tags.indexOf(F.cat) < 0) return false;
    if (F.budget && r.tier !== Number(F.budget)) return false;
    if (F.days && d.days[0] > Number(F.days)) return false;
    if (F.weather === 'cool' && !/[HM]/.test(d.tags)) return false;
    if (F.weather === 'warm' && d.tags.indexOf('B') < 0) return false;
    if (F.season && !seasonFits(r, F.season)) return false;
    if (F.dom && r.mode !== F.dom) return false;
    return true;
  }

  /* ---------- list renderer (filters + distance + pagination + images) ---------- */
  function renderList(box, items, o) {
    o = o || {};
    var token = {}; renderList.token = token;
    function finish(list, dist) {
      if (renderList.token !== token) return;
      var total = list.length, start = (S.page - 1) * PAGE_SIZE, pageItems = list.slice(start, start + PAGE_SIZE);
      if (!total) { box.innerHTML = '<div class="xp-empty">No destinations match these filters. Try removing a filter or two.</div>'; return; }
      box.innerHTML = '<div class="xp-count">Showing ' + (start + 1) + '–' + (start + pageItems.length) + ' of ' + total + ' destinations</div><div class="xp-grid">' +
        pageItems.map(function (d) { return DestCard(d, { dist: dist ? dist[d.id] : null, plan: { from: F.from } }); }).join('') + '</div>' + Pager(total, S.page);
      loadMeta(pageItems).then(function () { if (renderList.token === token) applyImages(box); });
    }
    var list = items.filter(passes);
    if (o.distance && F.dist && F.from.trim()) {
      box.innerHTML = spin('Measuring distances from ' + F.from + '…');
      geocode(F.from.trim()).then(function (origin) {
        return loadMeta(list).then(function () {
          var dist = {};
          list = list.filter(function (d) {
            var m = metaCache[d.id];
            if (!m || m.lat == null) return false;
            dist[d.id] = haversine(origin.lat, origin.lon, m.lat, m.lon);
            return dist[d.id] <= Number(F.dist);
          }).sort(function (a, b) { return dist[a.id] - dist[b.id]; });
          finish(list, dist);
        });
      }).catch(function (e) {
        if (renderList.token === token) box.innerHTML = errBox(e.message, 'rerender');
      });
    } else {
      if (o.sort) list = list.slice().sort(o.sort);
      finish(list, null);
    }
  }

  /* ---------- views ---------- */
  function viewStart() {
    setCrumbs([]);
    var tot = DESTS.length;
    root.innerHTML = '<div class="xp-head"><h2>Where do you want to go?</h2><p>Choose a trip type to begin. Search, filter by category, or answer a few questions to narrow down destinations.</p></div>' +
      '<div class="xp-choice">' +
      '<a class="xp-big india" href="#india"><span class="em">🇮🇳</span><h2>Explore India</h2><p>All 28 states and 8 Union Territories, with hundreds of destinations.</p><div class="xp-stats"><span>' + Object.keys(INDIA_MAP).length + ' regions</span><span>' + DESTS.filter(function (d) { return d.region.mode === 'india'; }).length + ' places</span></div></a>' +
      '<a class="xp-big world" href="#world"><span class="em">🌍</span><h2>Explore International</h2><p>Countries by continent: cities, beaches, mountains, heritage and adventure.</p><div class="xp-stats"><span>' + Object.keys(WORLD_MAP).length + ' countries</span><span>' + DESTS.filter(function (d) { return d.region.mode === 'world'; }).length + ' places</span></div></a></div>' +
      '<div class="xp-sec">Browse by what you love</div><div class="xp-tiles">' +
      CATS.map(function (c) { return Tile('#all/' + c[0], c[2], c[1], ''); }).join('') + '</div>';
    void tot;
  }

  function viewIndia() {
    setCrumbs([{ label: 'Explore India' }]);
    var states = REGIONS.filter(function (r) { return r.mode === 'india' && r.kind === 'State'; });
    var uts = REGIONS.filter(function (r) { return r.mode === 'india' && r.kind === 'Union Territory'; });
    root.innerHTML = '<div class="xp-head"><h2>🇮🇳 Select a state or Union Territory</h2><p>Pick a region to see every destination we have listed for it.</p></div>' +
      '<div class="xp-sec">' + states.length + ' States</div><div class="xp-tiles">' + states.map(function (r) { return Tile(regionLink(r), r.icon, r.name, r.dests.length + ' places'); }).join('') + '</div>' +
      '<div class="xp-sec">' + uts.length + ' Union Territories</div><div class="xp-tiles">' + uts.map(function (r) { return Tile(regionLink(r), r.icon, r.name, r.dests.length + ' places'); }).join('') + '</div>';
  }

  function viewWorld() {
    setCrumbs([{ label: 'International' }]);
    root.innerHTML = '<div class="xp-head"><h2>🌍 Select a continent</h2><p>Then choose a country to see its cities, beaches, mountains, heritage sites and adventure spots.</p></div>' +
      '<div class="xp-tiles cont">' + CONTINENTS.map(function (c) { return Tile(link('world', c.name), CONT_ICON[c.name] || '🌐', c.name, c.countries.length + ' countries'); }).join('') + '</div>';
  }

  function viewContinent(name) {
    var c = CONTINENTS.filter(function (x) { return x.name === name; })[0];
    if (!c) return viewNotFound();
    setCrumbs([{ label: 'International', href: '#world' }, { label: c.name }]);
    root.innerHTML = '<div class="xp-head"><h2>' + (CONT_ICON[c.name] || '') + ' ' + esc(c.name) + '</h2><p>Select a country.</p></div>' +
      '<div class="xp-tiles">' + c.countries.map(function (r) { return Tile(regionLink(r), r.icon, r.name, r.dests.length + ' places'); }).join('') + '</div>';
  }

  function viewRegion(r) {
    var parts = r.mode === 'india' ? [{ label: 'Explore India', href: '#india' }, { label: r.name }] :
      [{ label: 'International', href: '#world' }, { label: r.cont, href: link('world', r.cont) }, { label: r.name }];
    setCrumbs(parts);
    var info = '<div class="xp-head"><h2>' + r.icon + ' ' + esc(r.name) + '</h2><p>' + r.dests.length + ' destinations · Best time: ' + esc(r.best) + ' · ' + TIER_NAME[r.tier] + ' (≈ ' + inr(r.cost[0]) + '–' + inr(r.cost[1]) + ' per person per day, excl. flights)</p>' +
      (r.note ? '<p><b>Note:</b> ' + esc(r.note) + '</p>' : '') + '</div>';
    root.innerHTML = info + FilterBar({ distance: true }) + '<div id="xp-list"></div>';
    renderList(document.getElementById('xp-list'), r.dests, { distance: true });
    lastRender = function () { viewRegion(r); };
  }

  function viewAll(catKey) {
    if (catKey && CAT[catKey] && F.cat !== catKey) { F.cat = catKey; S.page = 1; }
    setCrumbs([{ label: 'Browse all destinations' }]);
    root.innerHTML = '<div class="xp-head"><h2>🔎 Browse all destinations</h2><p>Combine categories and filters across India and the world.</p></div>' + FilterBar({ dom: true }) + '<div id="xp-list"></div>';
    renderList(document.getElementById('xp-list'), DESTS, { sort: function (a, b) { return a.name.localeCompare(b.name); } });
    lastRender = function () { viewAll(); };
  }

  function viewSearch(q) {
    setCrumbs([{ label: 'Search: ' + q }]);
    var ql = q.toLowerCase();
    var regs = REGIONS.filter(function (r) { return r.name.toLowerCase().indexOf(ql) > -1 || r.cont.toLowerCase().indexOf(ql) > -1; });
    var items = DESTS.filter(function (d) { return d.name.toLowerCase().indexOf(ql) > -1; });
    var html = '<div class="xp-head"><h2>Results for “' + esc(q) + '”</h2></div>';
    if (regs.length) html += '<div class="xp-sec">States &amp; countries</div><div class="xp-tiles">' + regs.slice(0, 18).map(function (r) { return Tile(regionLink(r), r.icon, r.name, r.kind + ' · ' + r.dests.length + ' places'); }).join('') + '</div>';
    if (items.length) html += '<div class="xp-sec">Destinations</div>' + FilterBar({ dom: true }) + '<div id="xp-list"></div>';
    html += '<div id="xp-wiki"></div>';
    root.innerHTML = html;
    if (items.length) renderList(document.getElementById('xp-list'), items, { sort: function (a, b) { return a.name.localeCompare(b.name); } });
    if (!items.length && !regs.length) {
      var w = document.getElementById('xp-wiki');
      w.innerHTML = spin('Nothing in our list matches. Searching Wikipedia for attractions…');
      api({ action: 'query', list: 'search', srsearch: q + ' tourist attraction', srlimit: 10, srprop: 'snippet' }).then(function (j) {
        var res = (j.query && j.query.search) || [];
        if (!res.length) { w.innerHTML = '<div class="xp-empty">No results found. Try a different spelling.</div>'; return; }
        w.innerHTML = '<div class="xp-sec">Attractions &amp; places on Wikipedia</div><div class="xp-info">' + res.map(function (r) {
          return '<div class="xp-box"><h3>' + esc(r.title) + '</h3><p>' + esc(String(r.snippet).replace(/<[^>]+>/g, '')) + '…</p><p><a href="https://en.wikipedia.org/wiki/' + encodeURIComponent(r.title.replace(/ /g, '_')) + '" target="_blank" rel="noopener">Read on Wikipedia ↗</a></p></div>';
        }).join('') + '</div>';
      }).catch(function (e) { w.innerHTML = errBox(e.message, 'rerender'); });
    }
    lastRender = function () { viewSearch(q); };
  }

  function viewDetail(d) {
    var r = d.region;
    setCrumbs((r.mode === 'india' ? [{ label: 'Explore India', href: '#india' }, { label: r.name, href: regionLink(r) }] :
      [{ label: 'International', href: '#world' }, { label: r.cont, href: link('world', r.cont) }, { label: r.name, href: regionLink(r) }]).concat([{ label: d.name }]));
    root.innerHTML = spin('Loading ' + d.name + '…');
    lastRender = function () { viewDetail(d); };
    var mapQ = encodeURIComponent(d.name + ', ' + r.name);
    wikiDetail(d).then(function (w) {
      var cost = r.cost, dayTxt = d.days[0] + '–' + d.days[1] + ' days', total = destCost(d, d.days[0]);
      var main = d.tags.split('').slice(0, 2);
      var doList = [], tips = [];
      main.forEach(function (t) { TAG_INFO[t].d.forEach(function (x) { if (doList.indexOf(x) < 0) doList.push(x); }); tips.push(TAG_INFO[t].t); });
      var same = r.dests.filter(function (x) { return x !== d; });
      var related = same.filter(function (x) { return x.tags.charAt(0) === d.tags.charAt(0); }).concat(same).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 10);
      var html = '<div class="xp-hero' + (w && w.img ? '' : ' noimg') + '"' + (w && w.img ? ' style="background-image:url(\'' + esc(w.img) + '\')" role="img" aria-label="' + esc(d.name) + '"' : '') + '><div class="shade"><h1>' + esc(d.name) + '</h1><p>' + r.icon + ' ' + esc(r.name) + (r.mode === 'india' ? ', India' : ' · ' + esc(r.cont)) + '</p><div class="xp-tags" style="margin-top:8px">' + tagLabels(d.tags, 5) + '</div></div></div>' +
        '<div class="xp-detail-actions"><a class="xp-btn primary" href="' + planUrl(d) + '">✈️ Plan my trip</a><a class="xp-btn" href="#nearby" data-act="nearby">📍 Explore nearby places</a><a class="xp-btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + mapQ + '">Open in Google Maps ↗</a><a class="xp-btn" href="' + regionLink(r) + '">← All of ' + esc(r.name) + '</a></div>';
      html += w ? '<div class="xp-about"><p>' + esc(w.extract) + '</p><small>Source: <a href="' + esc(w.url) + '" target="_blank" rel="noopener">Wikipedia: ' + esc(w.title) + '</a> · Check that this is the place you mean.</small></div>' :
        '<div class="xp-about"><p>We could not find an encyclopedia summary for this place. The map and planning details below still apply.</p></div>';
      html += '<div class="xp-info">' +
        '<div class="xp-box"><h3>Location</h3><p>' + esc(d.name) + ', ' + esc(r.name) + (r.mode === 'india' ? ', India' : '') + '</p>' + (w && w.lat != null ? '<p>Coordinates: ' + w.lat.toFixed(3) + ', ' + w.lon.toFixed(3) + '</p>' : '') + '</div>' +
        '<div class="xp-box"><h3>Best time to visit</h3><p>' + esc(r.best) + ' <small>(typical for ' + esc(r.name) + '; conditions vary within a region)</small></p></div>' +
        '<div class="xp-box"><h3>Recommended days</h3><p>' + dayTxt + ' <small>(suggested for this type of place)</small></p></div>' +
        '<div class="xp-box"><h3>Estimated expenses</h3><p>' + TIER_NAME[r.tier] + ' region: about ' + inr(cost[0]) + '–' + inr(cost[1]) + ' per person per day, i.e. ≈ ' + inr(total[0]) + '–' + inr(total[1]) + ' for ' + d.days[0] + ' days. Excludes flights.</p></div>' +
        '<div class="xp-box"><h3>Things to do (typical for this kind of place)</h3><ul>' + doList.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="xp-box"><h3>Local transportation</h3><p>' + (r.mode === 'india' ? 'Reach the nearest city by train, bus or flight, then use taxis, autos or local buses. Check IRCTC and Google Maps for the best route.' : 'Use metro/transit passes, ride-hailing apps and taxis in cities; check intercity trains or buses on Google Maps or Rome2Rio.') + '</p></div>' +
        '<div class="xp-box"><h3>Travel tips</h3><ul>' + tips.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
          (r.note ? '<li>' + esc(r.note) + '</li>' : '') + (r.mode === 'world' ? '<li>Check visa and entry rules for your passport, plus travel insurance and currency.</li>' : '<li>Carry a valid photo ID.</li>') + '</ul></div></div>' +
        '<div class="xp-box xp-stays" id="xp-stays"><h3>Where to stay in ' + esc(d.name) + '</h3><p class="xp-meta">' + (w && w.lat != null ? 'Finding hotels, hostels and guest houses within 10 km…' : '') + '</p></div>' +
        '<div class="xp-box"><h3>Map</h3><iframe class="xp-map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map of ' + esc(d.name) + '" src="https://www.google.com/maps?q=' + mapQ + '&output=embed"></iframe></div>' +
        '<div class="xp-box" id="nearby" style="margin-top:14px"><h3>Explore nearby places</h3><p>More in ' + esc(r.name) + ':</p><div class="xp-near" style="margin:8px 0 12px">' + related.map(function (x) { return '<a href="' + destLink(x) + '">' + esc(x.name) + '</a>'; }).join('') + '</div><div id="xp-wnear">' + (w && w.lat != null ? '<p class="xp-meta">Loading places within 20 km…</p>' : '') + '</div></div>';
      root.innerHTML = html;
      initStays(d, r, w, document.getElementById('xp-stays'));
      if (w && w.lat != null) {
        wikiNearby(w.lat, w.lon, w.title).then(function (list) {
          var el = document.getElementById('xp-wnear'); if (!el) return;
          el.innerHTML = list.length ? '<p class="xp-meta">Within 20 km, from Wikipedia (may include non-tourist places):</p><div class="xp-near" style="margin-top:8px">' + list.map(function (x) { return '<a target="_blank" rel="noopener" href="https://en.wikipedia.org/?curid=' + x.pageid + '">' + esc(x.title) + ' · ' + (x.dist / 1000).toFixed(1) + ' km ↗</a>'; }).join('') + '</div>' : '';
        }).catch(function () { var el = document.getElementById('xp-wnear'); if (el) el.innerHTML = ''; });
      }
    }).catch(function (e) { root.innerHTML = errBox(e.message || 'Could not load details.', 'rerender'); });
  }

  /* ---------- Destination matcher ---------- */
  function viewRecommend() {
    setCrumbs([{ label: 'Trip finder' }]);
    root.innerHTML = '<div class="xp-head"><h2>✦ Trip finder</h2><p>Answer six quick questions and we will rank destinations that match.</p></div>' +
      '<form class="xp-form" id="xp-rec" novalidate>' +
      '<label>1. Indian or international trip?<select name="mode"><option value="india">🇮🇳 India</option><option value="world">🌍 International</option><option value="both">Either</option></select></label>' +
      '<label>2. Budget per person (₹, excl. flights)<input name="budget" type="number" min="1000" step="500" value="25000" required></label>' +
      '<label>3. Days available<input name="days" type="number" min="1" max="30" value="5" required></label>' +
      '<label>4. People travelling<input name="people" type="number" min="1" max="30" value="2" required></label>' +
      '<label>6. Preferred season<select name="season"><option value="any">Any</option>' + Object.keys(SEASONS).map(function (k) { return '<option value="' + k + '">' + SEASONS[k].label + '</option>'; }).join('') + '</select></label>' +
      '<label>Travelling from (optional)<input name="from" type="text" placeholder="e.g. Chennai"></label>' +
      '<fieldset class="full" style="border:0"><legend style="font-weight:700;font-size:.78rem;margin-bottom:6px">5. What type of places do you prefer? (pick any)</legend><div class="xp-chips">' +
      CATS.map(function (c) { return '<label class="xp-chip" style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" name="types" value="' + c[0] + '" style="padding:0"> ' + c[2] + ' ' + c[1] + '</label>'; }).join('') + '</div></fieldset>' +
      '<div class="full"><button class="xp-btn primary" type="submit">Find my destinations</button></div></form><div id="xp-rec-out" style="margin-top:20px"></div>';
    var form = document.getElementById('xp-rec');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var p = { mode: fd.get('mode'), budget: Number(fd.get('budget')), days: Number(fd.get('days')), people: Number(fd.get('people')), season: fd.get('season'), from: String(fd.get('from') || '').trim(), types: fd.getAll('types') };
      var out = document.getElementById('xp-rec-out');
      if (!(p.budget >= 1000) || !(p.days >= 1) || !(p.people >= 1)) { out.innerHTML = '<div class="xp-error">Please enter a budget, number of days and number of travellers.</div>'; return; }
      var ranked = recommend(p);
      if (!ranked.length) { out.innerHTML = '<div class="xp-empty">No destinations fit those answers. Try a larger budget, more days or fewer categories.</div>'; return; }
      S.recs = { p: p, list: ranked }; S.page = 1; renderRecs();
    });
  }
  function recommend(p) {
    var perDay = p.budget / p.days;
    var scored = [];
    DESTS.forEach(function (d) {
      var r = d.region;
      if (p.mode !== 'both' && r.mode !== p.mode) return;
      var s = 0, why = [];
      var matched = p.types.filter(function (t) { return d.tags.indexOf(t) > -1; });
      if (p.types.length) {
        if (!matched.length) return;
        s += matched.length * 3;
        why.push('Matches ' + matched.map(function (t) { return CAT[t].label; }).join(', '));
      }
      if (perDay < r.cost[0] * 0.8) return; // clearly too expensive for the budget
      if (perDay <= r.cost[1] * 1.3) { s += 3; why.push('fits ≈ ' + inr(perDay) + '/day'); } else { s += 1; why.push('comfortably within budget'); }
      if (p.season !== 'any') { if (seasonFits(r, p.season)) { s += 2; why.push('good in ' + SEASONS[p.season].label.split(' ')[0].toLowerCase()); } else s -= 3; }
      if (d.days[0] <= p.days) s += 1; else s -= 2;
      s += Math.random() * 0.8;
      scored.push({ d: d, s: s, why: why.join(' · ') });
    });
    scored.sort(function (a, b) { return b.s - a.s; });
    var best = scored.length ? scored[0].s : 1;
    return scored.slice(0, 36).map(function (x) { x.pct = Math.max(40, Math.min(99, Math.round(x.s / best * 99))); return x; });
  }
  function renderRecs() {
    var out = document.getElementById('xp-rec-out') || root.appendChild(document.createElement('div'));
    var R = S.recs, total = R.list.length, start = (S.page - 1) * PAGE_SIZE, items = R.list.slice(start, start + PAGE_SIZE);
    out.innerHTML = '<div class="xp-sec">Top ' + total + ' matches for ' + R.p.people + ' traveller' + (R.p.people > 1 ? 's' : '') + ', ' + R.p.days + ' days</div><div class="xp-grid">' +
      items.map(function (x) {
        var c = destCost(x.d, R.p.days);
        return DestCard(x.d, { match: x.pct + '% match', why: x.why, plan: { days: R.p.days, people: R.p.people, from: R.p.from } }).replace(/(Suggested [^<]*?per person)/, 'For ' + R.p.days + ' days ≈ ' + inr(c[0]) + '–' + inr(c[1]) + ' per person');
      }).join('') + '</div>' + Pager(total, S.page);
    loadMeta(items.map(function (x) { return x.d; })).then(function () { applyImages(out); });
  }

  function viewNotFound() {
    setCrumbs([]);
    root.innerHTML = '<div class="xp-empty">We could not find that page. <a href="#">Back to the start</a>.</div>';
  }

  /* ---------- router ---------- */
  function route() {
    var seg = location.hash.slice(1).split('/').filter(Boolean).map(function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } });
    lastRender = null; renderList.token = null;
    var first = seg[0];
    var r, d;
    if (!first) return viewStart();
    if (first === 'search') return viewSearch(seg.slice(1).join('/'));
    if (first === 'all') return viewAll(seg[1]);
    if (first === 'recommend') return viewRecommend();
    if (first === 'india') {
      if (!seg[1]) return viewIndia();
      r = INDIA_MAP[seg[1]]; if (!r) return viewNotFound();
      if (!seg[2]) return viewRegion(r);
      d = r.dests.filter(function (x) { return x.name === seg[2]; })[0];
      return d ? viewDetail(d) : viewNotFound();
    }
    if (first === 'world') {
      if (!seg[1]) return viewWorld();
      if (!seg[2]) return viewContinent(seg[1]);
      r = WORLD_MAP[seg[2]]; if (!r) return viewNotFound();
      if (!seg[3]) return viewRegion(r);
      d = r.dests.filter(function (x) { return x.name === seg[3]; })[0];
      return d ? viewDetail(d) : viewNotFound();
    }
    viewNotFound();
  }

  window.addEventListener('hashchange', function () { S.page = 1; if (!/^#search/.test(location.hash)) { searchBox.value = ''; clearBtn.hidden = true; } route(); window.scrollTo(0, 0); });

  /* ---------- events ---------- */
  root.addEventListener('click', function (e) {
    var saveButton = e.target.closest('[data-save-destination]');
    if (saveButton) {
      var destination = DESTS.filter(function (item) { return item.id === saveButton.getAttribute('data-save-destination'); })[0];
      if (!destination) return;
      saveButton.disabled = true;
      var region = destination.region;
      fetch(API_BASE + '/destinations/' + encodeURIComponent(destination.id) + '/save', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: destination.id,
          name: destination.name,
          country: region.mode === 'india' ? 'India' : region.name,
          region: region.mode === 'india' ? region.name : region.cont,
          kind: region.kind,
          bestSeason: region.best,
          costTier: String(region.tier),
          tags: Array.from(destination.tags),
          latitude: null,
          longitude: null,
          imageUrl: '',
          sourceUrl: ''
        })
      }).then(function (response) {
        return response.json().then(function (body) {
          if (!response.ok) {
            var error = new Error(body.error || 'Could not save this destination.');
            error.status = response.status;
            throw error;
          }
          saveButton.textContent = 'Saved';
          saveButton.title = 'Saved to your account';
        });
      }).catch(function (error) {
        saveButton.disabled = false;
        if (error.status === 401) {
          window.location.href = 'login.html';
          return;
        }
        saveButton.textContent = 'Try again';
        saveButton.title = error.message;
      });
      return;
    }
    var t = e.target.closest('[data-page],[data-cat],[data-act]');
    if (!t) return;
    if (t.hasAttribute('data-page')) {
      var n = Number(t.getAttribute('data-page')); if (!(n >= 1)) return;
      S.page = n;
      if (document.getElementById('xp-rec-out') && S.recs && !document.getElementById('xp-list')) renderRecs(); else if (lastRender) lastRender();
      var top = document.querySelector('.xp-crumbs'); if (top && top.scrollIntoView) top.scrollIntoView({ behavior: 'smooth' });
    } else if (t.hasAttribute('data-cat')) {
      F.cat = t.getAttribute('data-cat'); S.page = 1; if (lastRender) lastRender();
    } else if (t.getAttribute('data-act') === 'reset') {
      F = { cat: '', budget: '', days: '', weather: '', season: '', dom: '', from: '', dist: '' }; S.page = 1; if (lastRender) lastRender();
    } else if (t.getAttribute('data-act') === 'rerender') {
      route();
    } else if (t.getAttribute('data-act') === 'nearby') {
      e.preventDefault(); var nb = document.getElementById('nearby'); if (nb) nb.scrollIntoView({ behavior: 'smooth' });
    }
  });
  root.addEventListener('change', function (e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-f');
    if (!k) return;
    F[k] = e.target.value; S.page = 1; if (lastRender) lastRender();
  });

  var timer;
  searchBox.addEventListener('input', function () {
    clearTimeout(timer);
    var q = searchBox.value.trim();
    clearBtn.hidden = !searchBox.value;
    timer = setTimeout(function () {
      if (q.length >= 2) { history.replaceState(null, '', '#search/' + encodeURIComponent(q)); S.page = 1; route(); }
      else if (!q && /^#search/.test(location.hash)) { history.replaceState(null, '', location.pathname); S.page = 1; route(); }
    }, 300);
  });
  clearBtn.addEventListener('click', function () { searchBox.value = ''; clearBtn.hidden = true; if (/^#search/.test(location.hash)) { history.replaceState(null, '', location.pathname); route(); } searchBox.focus(); });

  route();
})();
