/* ==========================================================
   Tripsyc — Find Stays (stays.js)
   Handles destination stay search, night calculation, filters,
   side-by-side comparison, reviews, external booking links,
   and saving accommodations to a user's trip.
   ========================================================== */
(function () {
  'use strict';

  var form = document.getElementById('stay-search-form');
  if (!form) return;

  var API_BASE = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  var DATA_KEY = 'tripsync_data_v1';

  var state = {
    stays: [],
    filtered: [],
    query: null,
    selectedCategory: 'All',
    compareIds: [],
    savedStays: [],
    trips: [],
    currentTripId: null,
    liveCount: 0,
    sampleCount: 0,
    disclaimer: ''
  };
  var searchSequence = 0;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function money(n) {
    return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
  }

  function readLocalState() {
    try {
      var parsed = JSON.parse(localStorage.getItem(DATA_KEY));
      if (parsed && Array.isArray(parsed.trips)) return parsed;
    } catch (e) {}
    return { trips: [], current: null, user: null };
  }

  function apiRequest(route, options) {
    options = options || {};
    var headers = Object.assign({}, options.headers || {});
    if (options.body) headers['Content-Type'] = 'application/json';
    return fetch(API_BASE + route, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body,
      credentials: 'include'
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        if (!response.ok) {
          var err = new Error(body.error || 'Request failed.');
          err.status = response.status;
          throw err;
        }
        return body;
      });
    });
  }

  function setStayFeedback(message, kind) {
    var el = $('st-feedback');
    if (!el) return;
    el.className = 'st-form-message' + (kind ? ' ' + kind : '');
    el.textContent = message || '';
    el.hidden = !message;
  }

  /* ---------- Destination autocomplete ---------- */
  function populateDestinationDatalist() {
    var listEl = $('stay-destinations');
    if (!listEl) return;
    var names = [];
    var seen = {};
    (window.TS_INDIA || []).forEach(function (r) {
      if (!seen[r.n]) { seen[r.n] = 1; names.push(r.n); }
      String(r.d || '').split('|').forEach(function (entry) {
        var name = entry.slice(0, entry.lastIndexOf(':')).trim();
        if (name && !seen[name]) { seen[name] = 1; names.push(name); }
      });
    });
    (window.TS_WORLD || []).forEach(function (cont) {
      (cont.countries || []).forEach(function (c) {
        String(c.d || '').split('|').forEach(function (entry) {
          var name = entry.slice(0, entry.lastIndexOf(':')).trim();
          if (name && !seen[name]) { seen[name] = 1; names.push(name); }
        });
      });
    });
    listEl.innerHTML = names.sort().map(function (n) {
      return '<option value="' + esc(n) + '">';
    }).join('');
  }

  /* ---------- Dates & Nights calculation ---------- */
  function toIsoDate(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function calcNights(checkInStr, checkOutStr) {
    if (!checkInStr || !checkOutStr) return 0;
    var start = new Date(checkInStr + 'T00:00:00');
    var end = new Date(checkOutStr + 'T00:00:00');
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
    return Math.round((end.getTime() - start.getTime()) / 86400000);
  }

  function updateNightsUI() {
    var inEl = $('st-checkin');
    var outEl = $('st-checkout');
    var dispEl = $('st-nights-display');
    var nightsEl = $('st-nights');
    var sumEl = $('st-dates-summary');
    if (!inEl || !outEl) return;

    if (inEl.value) {
      outEl.min = inEl.value;
      if (outEl.value && outEl.value < inEl.value) outEl.value = inEl.value;
    }
    var n = calcNights(inEl.value, outEl.value);
    if (n <= 0) {
      n = 1;
      if (inEl.value) {
        var nextDay = new Date(inEl.value + 'T00:00:00');
        nextDay.setDate(nextDay.getDate() + 1);
        outEl.value = toIsoDate(nextDay);
      }
    }
    if (nightsEl) nightsEl.value = String(n);
    dispEl.textContent = n + ' night' + (n === 1 ? '' : 's');
    if (inEl.value && outEl.value && n > 0) {
      var opts = { day: 'numeric', month: 'short' };
      var d1 = new Date(inEl.value + 'T00:00:00').toLocaleDateString('en-IN', opts);
      var d2 = new Date(outEl.value + 'T00:00:00').toLocaleDateString('en-IN', opts);
      sumEl.textContent = d1 + ' → ' + d2;
    } else sumEl.textContent = 'Select dates';
  }

  function updateCheckoutFromNights() {
    var checkIn = $('st-checkin').value;
    var nights = Math.max(1, Math.min(365, parseInt($('st-nights').value, 10) || 1));
    $('st-nights').value = String(nights);
    if (checkIn) {
      var checkout = new Date(checkIn + 'T00:00:00');
      checkout.setDate(checkout.getDate() + nights);
      $('st-checkout').value = toIsoDate(checkout);
    }
    updateNightsUI();
  }

  function setDefaultDates() {
    var today = new Date();
    var tomorrow = new Date(today.getTime() + 86400000);
    var dayAfter3 = new Date(today.getTime() + 3 * 86400000);
    var inEl = $('st-checkin');
    var outEl = $('st-checkout');
    inEl.min = toIsoDate(today);
    if (!inEl.value) inEl.value = toIsoDate(tomorrow);
    if (!outEl.value) outEl.value = toIsoDate(dayAfter3);
    updateNightsUI();
  }

  /* ---------- Trip selector & saved stays ---------- */
  function refreshTripsUI(local) {
    state.trips = (local && local.trips) || [];
    var params = new URLSearchParams(location.search);
    var requestedTrip = params.get('tripId');
    if (requestedTrip && state.trips.some(function (t) { return t.id === requestedTrip; })) {
      state.currentTripId = requestedTrip;
    } else if (local && local.current && state.trips.some(function (t) { return t.id === local.current; })) {
      state.currentTripId = local.current;
    } else if (state.trips.length) {
      state.currentTripId = state.trips[0].id;
    } else {
      state.currentTripId = null;
    }

    var pill = $('st-trip-pill');
    var sel = $('st-active-trip');
    var openLink = $('st-open-trip-link');

    if (state.trips.length && pill && sel) {
      pill.hidden = false;
      sel.innerHTML = state.trips.map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === state.currentTripId ? ' selected' : '') + '>' +
          esc(t.name) + (t.to ? ' (' + esc(t.to) + ')' : '') + '</option>';
      }).join('');
      if (openLink && state.currentTripId) {
        openLink.hidden = false;
        openLink.href = 'trip.html?id=' + encodeURIComponent(state.currentTripId);
      }
      applyTripDefaultsIfEmpty();
    } else if (pill) {
      pill.hidden = true;
    }
  }

  function activeTripObj() {
    for (var i = 0; i < state.trips.length; i++) {
      if (state.trips[i].id === state.currentTripId) return state.trips[i];
    }
    return null;
  }

  function applyTripDefaultsIfEmpty() {
    var params = new URLSearchParams(location.search);
    var destParam = params.get('to') || params.get('destination');
    var trip = activeTripObj();

    if (destParam && !$('st-dest').value) {
      $('st-dest').value = destParam;
    } else if (trip && trip.to && !$('st-dest').value) {
      $('st-dest').value = trip.to;
    }

    if (trip) {
      var todayStr = toIsoDate(new Date());
      if (trip.start && trip.start >= todayStr) $('st-checkin').value = trip.start;
      if (trip.end && trip.end >= $('st-checkin').value) $('st-checkout').value = trip.end;
      if (trip.size) $('st-adults').value = trip.size;
      updateNightsUI();
    }
  }

  function loadSavedStays() {
    return apiRequest('/stays/saved').then(function (res) {
      state.savedStays = res.stays || [];
      renderSavedStays();
      renderCards();
    }).catch(function () {
      state.savedStays = [];
      renderSavedStays();
      setStayFeedback('Could not load saved accommodations. Please try again.', 'error');
    });
  }

  function isSavedToCurrentTrip(stayId) {
    if (!state.currentTripId) return false;
    return state.savedStays.some(function (s) {
      return s.tripId === state.currentTripId && s.externalId === stayId;
    });
  }

  function renderSavedStays() {
    var listEl = $('st-saved-list');
    var emptyEl = $('st-saved-empty');
    if (!listEl || !emptyEl) return;

    if (!state.savedStays.length) {
      listEl.innerHTML = '';
      emptyEl.style.display = '';
      return;
    }
    emptyEl.style.display = 'none';
    listEl.innerHTML = state.savedStays.map(function (s) {
      var dates = s.checkIn && s.checkOut ? s.checkIn + ' → ' + s.checkOut : s.nights + ' night' + (s.nights === 1 ? '' : 's');
      return '<article class="st-saved-card">' +
        '<div class="st-saved-card-head">' +
          '<div><span class="tag go">' + esc(s.tripName || 'Saved trip') + '</span>' +
          '<h4 style="margin-top:6px">' + esc(s.name) + '</h4></div>' +
          '<button type="button" class="btn small alt" data-remove-saved="' + esc(s.id) + '" aria-label="Remove saved stay">✕</button>' +
        '</div>' +
        '<p class="muted" style="font-size:.78rem">' + esc(s.category) + ' · ' + esc(s.destination) + '</p>' +
        '<p style="font-size:.82rem"><b>' + money(s.pricePerNight) + '</b>/night × ' + s.nights + ' = <b>' + money(s.totalPrice) + '</b></p>' +
        '<p class="muted" style="font-size:.75rem">' + esc(dates) + ' · ' + s.adults + ' adult(s), ' + s.rooms + ' room(s)</p>' +
        '<div style="display:flex;gap:8px;margin-top:4px;flex-wrap:wrap">' +
          '<a class="btn small" href="trip.html?id=' + encodeURIComponent(s.tripId) + '">View in trip</a>' +
          (s.bookingUrl ? '<a class="btn small alt" target="_blank" rel="noopener" href="' + esc(s.bookingUrl) + '">Book link ↗</a>' : '') +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- Filtering & Sorting ---------- */
  function selectedFacilities() {
    return [].slice.call(document.querySelectorAll('input[name="fac"]:checked')).map(function (el) {
      return el.value;
    });
  }

  function applyFilters() {
    if (!state.stays.length) {
      state.filtered = [];
      renderCards();
      return;
    }

    var cat = state.selectedCategory;
    var minP = parseFloat($('flt-min-price').value);
    var maxP = parseFloat($('flt-max-price').value);
    var minRating = parseFloat($('flt-rating').value) || 0;
    var facs = selectedFacilities();
    var sortBy = $('flt-sort').value;

    var list = state.stays.filter(function (s) {
      if (cat && cat !== 'All' && s.category !== cat) return false;
      if (Number.isFinite(minP) && minP > 0 && s.pricePerNight < minP) return false;
      if (Number.isFinite(maxP) && maxP > 0 && s.pricePerNight > maxP) return false;
      if (minRating > 0 && (Number(s.rating) || 0) < minRating) return false;
      if (facs.length) {
        var stayFacs = (s.facilities || []).map(function (f) { return f.toLowerCase(); });
        var hasAll = facs.every(function (req) {
          return stayFacs.indexOf(req.toLowerCase()) > -1;
        });
        if (!hasAll) return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      list.sort(function (a, b) { return a.pricePerNight - b.pricePerNight; });
    } else if (sortBy === 'price-desc') {
      list.sort(function (a, b) { return b.pricePerNight - a.pricePerNight; });
    } else if (sortBy === 'rating-desc') {
      list.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
    } else if (sortBy === 'distance-asc') {
      list.sort(function (a, b) { return (a.distanceKm || 999) - (b.distanceKm || 999); });
    }

    state.filtered = list;
    renderCards();
  }

  function renderBanner() {
    var banner = $('st-result-banner');
    if (!banner || !state.query) return;
    var q = state.query;
    var info = '<div><b>' + esc(q.destination) + '</b>' +
      (q.region ? ' (' + esc(q.region) + ')' : '') +
      ' · ' + q.nights + ' night' + (q.nights === 1 ? '' : 's') +
      ' · ' + q.adults + ' adult' + (q.adults === 1 ? '' : 's') +
      ' · ' + q.rooms + ' room' + (q.rooms === 1 ? '' : 's') +
      (q.budgetPerNight ? ' · Target ≤ ' + money(q.budgetPerNight) + '/night' : '') +
      '<br><small>' + state.liveCount + ' OpenStreetMap properties + ' + state.sampleCount + ' estimated category listings · ' + esc(state.disclaimer) + '</small></div>';
    banner.innerHTML = info + '<span><b>' + state.filtered.length + '</b> shown</span>';
  }

  function renderCards() {
    var grid = $('st-grid');
    var emptyInit = $('st-initial-empty');
    if (!grid) return;

    if (!state.query) {
      grid.innerHTML = '';
      if (emptyInit) emptyInit.style.display = '';
      return;
    }
    if (emptyInit) emptyInit.style.display = 'none';
    renderBanner();

    if (!state.filtered.length) {
      grid.innerHTML = '<div class="empty" style="grid-column:1/-1"><span class="hand">no exact matches</span>' +
        '<p class="big">No accommodations match these filters.</p>' +
        '<p class="muted" style="margin-top:8px">Try widening your price range, clearing facility checkboxes, or selecting All stays.</p></div>';
      return;
    }

    var nights = state.query.nights || 1;
    var rooms = state.query.rooms || 1;

    grid.innerHTML = state.filtered.map(function (s) {
      var totalPrice = Math.round(s.pricePerNight * nights * 100) / 100;
      var inCompare = state.compareIds.indexOf(s.id) > -1;
      var saved = isSavedToCurrentTrip(s.id);
      var contactLine = s.phone
        ? '📞 ' + esc(s.phone)
        : (s.website ? '🌐 Website listed' : 'Contact not listed — see external booking links');
      var latestRev = (s.reviews && s.reviews[0]) || null;
      var ratingText = s.rating
        ? '★ ' + Number(s.rating).toFixed(1) + (s.reviewCount ? ' (' + s.reviewCount + ')' : ' (est.)')
        : 'Unrated';

      return '<article class="st-card">' +
        '<div class="st-card-media">' +
          '<img src="' + esc(s.imageUrl || s.fallbackImageUrl) + '" alt="' + esc(s.name) + '" onerror="this.onerror=null;this.src=\'' + esc(s.fallbackImageUrl || 'assets/stays/threestar.svg') + '\'">' +
          '<span class="st-badge-source' + (s.isSample ? ' sample' : '') + '">' + (s.isSample ? 'Sample / Estimated' : 'OpenStreetMap') + '</span>' +
          '<label class="st-compare-flag"><input type="checkbox" data-compare="' + esc(s.id) + '"' + (inCompare ? ' checked' : '') + '>Compare</label>' +
        '</div>' +
        '<div class="st-card-body">' +
          '<div class="st-card-top">' +
            '<div><span class="tag idea">' + esc(s.category) + '</span><h3 style="margin-top:6px">' + esc(s.name) + '</h3></div>' +
            '<span class="st-rating-pill">' + esc(ratingText) + '</span>' +
          '</div>' +
          '<p class="st-meta-line">📍 ' + esc(s.address) + '</p>' +
          (s.nearbyAttraction ? '<p class="st-meta-line">🧭 ' + esc(s.distanceKm != null ? s.distanceKm + ' km' : 'Nearby') + ' from ' + esc(s.nearbyAttraction) + '</p>' : '') +
          '<div class="st-price-box">' +
            '<div class="st-price-night"><span class="label">Est. per night</span><br><b>' + money(s.pricePerNight) + '</b></div>' +
            '<div class="st-price-total"><span class="label">' + nights + ' night' + (nights === 1 ? '' : 's') + ' total</span><b>' + money(totalPrice) + '</b>' +
            (rooms > 1 ? '<small class="muted">' + rooms + ' rooms: ' + money(totalPrice * rooms) + '</small>' : '') + '</div>' +
          '</div>' +
          '<div class="st-facilities">' + (s.facilities || []).slice(0, 6).map(function (f) {
            return '<span class="st-fac-pill">' + esc(f) + '</span>';
          }).join('') + '</div>' +
          '<p class="st-meta-line">' + contactLine + '</p>' +
          (latestRev
            ? '<div class="st-review-snippet"><b>' + esc(latestRev.authorName) + '</b> (' + latestRev.rating + '★): ' + esc(latestRev.comment || 'Rated stay') + '</div>'
            : '<p class="st-meta-line">Reviews: ' + (s.reviewCount ? s.reviewCount + ' saved' : 'No user reviews yet — add one in View Details') + '</p>') +
          '<div class="st-card-actions">' +
            '<button type="button" class="btn small alt" data-details="' + esc(s.id) + '">View Details</button>' +
            '<button type="button" class="btn small pine" data-book="' + esc(s.id) + '">Book Now ↗</button>' +
            '<button type="button" class="btn small st-save-btn' + (saved ? ' pine' : '') + '" data-save-stay="' + esc(s.id) + '">' +
              (saved ? '✓ Saved to Trip' : 'Save to My Trip') + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- Search handler ---------- */
  function runSearch(e) {
    if (e) e.preventDefault();
    var errEl = $('st-form-error');
    var searchBtn = $('st-search-btn');
    errEl.hidden = true;
    setStayFeedback('', '');

    var dest = $('st-dest').value.trim();
    var checkIn = $('st-checkin').value;
    var checkOut = $('st-checkout').value;
    var adults = parseInt($('st-adults').value, 10) || 2;
    var rooms = parseInt($('st-rooms').value, 10) || 1;
    var budgetRaw = $('st-budget').value.trim();
    var budget = budgetRaw === '' ? '' : Number(budgetRaw);

    if (!dest) {
      errEl.textContent = 'Please enter a destination (e.g. Kodaikanal, Goa, Manali, Jaipur).';
      errEl.hidden = false;
      $('st-dest').focus();
      return;
    }
    if (checkIn && checkOut && checkOut < checkIn) {
      errEl.textContent = 'Check-out date cannot be before check-in date.';
      errEl.hidden = false;
      return;
    }

    $('st-controls').hidden = false;
    $('st-initial-empty').style.display = 'none';
    $('st-grid').innerHTML = '<div class="st-loading" style="grid-column:1/-1"><i></i><span>Searching stays in ' + esc(dest) + '…</span></div>';

    var params = new URLSearchParams();
    params.set('destination', dest);
    if (checkIn) params.set('checkIn', checkIn);
    if (checkOut) params.set('checkOut', checkOut);
    params.set('adults', String(adults));
    params.set('rooms', String(rooms));
    if (budget !== '' && Number.isFinite(budget) && budget >= 0) {
      params.set('budget', String(budget));
      $('flt-max-price').value = String(budget);
    }

    var requestSequence = ++searchSequence;
    if (searchBtn) { searchBtn.disabled = true; searchBtn.textContent = 'Searching…'; }
    apiRequest('/stays/search?' + params.toString()).then(function (result) {
      if (requestSequence !== searchSequence) return;
      state.stays = result.stays || [];
      state.query = result.query;
      state.liveCount = result.liveCount || 0;
      state.sampleCount = result.sampleCount || 0;
      state.disclaimer = result.disclaimer || '';
      state.compareIds = [];
      updateCompareTray();
      applyFilters();
      if (searchBtn) { searchBtn.disabled = false; searchBtn.textContent = 'Find Stays'; }
    }).catch(function (error) {
      if (requestSequence !== searchSequence) return;
      if (searchBtn) { searchBtn.disabled = false; searchBtn.textContent = 'Find Stays'; }
      if (error.status === 401) {
        location.href = 'login.html';
        return;
      }
      setStayFeedback(error.message || 'Could not search stays.', 'error');
      $('st-grid').innerHTML = '<div class="empty" style="grid-column:1/-1"><p class="big">Could not search stays</p><p class="muted" style="margin-top:8px">' + esc(error.message) + '</p></div>';
    });
  }

  /* ---------- Compare ---------- */
  function findStayById(id) {
    for (var i = 0; i < state.stays.length; i++) {
      if (state.stays[i].id === id) return state.stays[i];
    }
    return null;
  }

  function updateCompareTray() {
    var tray = $('st-compare-tray');
    var countEl = $('st-compare-count');
    var namesEl = $('st-compare-names');
    if (!tray) return;

    if (!state.compareIds.length) {
      tray.hidden = true;
      return;
    }
    tray.hidden = false;
    countEl.textContent = state.compareIds.length + ' stay' + (state.compareIds.length === 1 ? '' : 's') + ' selected';
    namesEl.textContent = state.compareIds.map(function (id) {
      var s = findStayById(id);
      return s ? s.name : '';
    }).filter(Boolean).join(' · ');
  }

  /* ---------- Modals ---------- */
  function openModal(title, html) {
    $('st-modal-title').textContent = title;
    $('st-modal-body').innerHTML = html;
    $('st-modal-backdrop').hidden = false;
  }

  function closeModal() {
    $('st-modal-backdrop').hidden = true;
    $('st-modal-body').innerHTML = '';
  }

  function openDetailsModal(stay) {
    var nights = (state.query && state.query.nights) || 1;
    var totalPrice = Math.round(stay.pricePerNight * nights * 100) / 100;
    var reviewsHtml = (stay.reviews && stay.reviews.length)
      ? stay.reviews.map(function (r) {
          return '<div class="st-review-snippet" style="margin-bottom:8px"><b>' + esc(r.authorName) + '</b> · ' + r.rating + '★<br>' + esc(r.comment || '') + '</div>';
        }).join('')
      : '<p class="muted">No user reviews saved yet. Be the first to review this property.</p>';

    var html =
      '<img class="st-detail-hero" src="' + esc(stay.imageUrl || stay.fallbackImageUrl) + '" alt="' + esc(stay.name) + '" onerror="this.onerror=null;this.src=\'' + esc(stay.fallbackImageUrl) + '\'">' +
      '<div class="st-detail-grid">' +
        '<div>' +
          '<span class="tag idea">' + esc(stay.category) + '</span> ' +
          '<span class="tag ' + (stay.isSample ? 'wait' : 'go') + '">' + (stay.isSample ? 'Sample / Estimated' : 'OpenStreetMap Data') + '</span>' +
          '<p style="margin-top:10px"><b>Address:</b> ' + esc(stay.address) + '</p>' +
          '<p style="margin-top:6px"><b>Nearest attraction:</b> ' + esc(stay.nearbyAttraction) + (stay.distanceKm != null ? ' (' + stay.distanceKm + ' km)' : '') + '</p>' +
          '<p style="margin-top:6px"><b>Contact:</b> ' + (stay.phone ? '<a href="tel:' + esc(stay.phone) + '">' + esc(stay.phone) + '</a>' : 'Not listed') +
          (stay.website ? ' · <a target="_blank" rel="noopener" href="' + esc(stay.website) + '">Official website ↗</a>' : '') + '</p>' +
          '<p style="margin-top:10px"><b>Facilities:</b></p>' +
          '<div class="st-facilities" style="margin-top:6px">' + (stay.facilities || []).map(function (f) { return '<span class="st-fac-pill">' + esc(f) + '</span>'; }).join('') + '</div>' +
        '</div>' +
        '<div class="side-card" style="margin-bottom:0">' +
          '<span class="label">Stay cost estimate</span>' +
          '<p style="font-size:1.4rem;font-family:\'Fraunces\',serif;font-weight:800;margin:6px 0">' + money(stay.pricePerNight) + ' <small class="muted" style="font-size:.8rem">/ night</small></p>' +
          '<p><b>' + nights + ' night' + (nights === 1 ? '' : 's') + ' total:</b> ' + money(totalPrice) + '</p>' +
          '<p class="muted" style="font-size:.76rem;margin-top:8px">' + esc(stay.availabilityNote) + '</p>' +
          '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
            '<button type="button" class="btn small pine" data-modal-book="' + esc(stay.id) + '">Book Now ↗</button>' +
            '<button type="button" class="btn small" data-modal-save="' + esc(stay.id) + '">Save to My Trip</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="side-card" style="margin-bottom:0">' +
        '<h3>Reviews (' + (stay.reviewCount || 0) + ')</h3>' +
        '<div id="st-modal-reviews">' + reviewsHtml + '</div>' +
        '<form id="st-review-form" data-stay-id="' + esc(stay.id) + '" style="margin-top:14px;border-top:1px dotted var(--ink-soft);padding-top:12px">' +
          '<h4>Write a review</h4>' +
          '<div class="row2" style="margin-top:8px">' +
            '<div class="field"><label class="label" for="rv-rating">Rating</label><select id="rv-rating" name="rating"><option value="5">5 ★ Excellent</option><option value="4">4 ★ Good</option><option value="3">3 ★ Okay</option><option value="2">2 ★ Poor</option><option value="1">1 ★ Bad</option></select></div>' +
            '<div class="field"><label class="label" for="rv-comment">Review</label><div class="in"><input type="text" id="rv-comment" name="comment" maxlength="1000" placeholder="Share cleanliness, location, host tips…"></div></div>' +
          '</div>' +
          '<button type="submit" class="btn small">Post review</button>' +
        '</form>' +
      '</div>';

    openModal(stay.name, html);
  }

  function openBookingModal(stay) {
    var links = stay.bookingLinks || {};
    var rows = [];
    if (stay.website) rows.push({ label: 'Official Property Website', url: stay.website, note: 'Direct property page listed on OpenStreetMap' });
    if (links.googleHotels) rows.push({ label: 'Google Hotels', url: links.googleHotels, note: 'Compare live room rates & availability across partners' });
    if (links.bookingCom) rows.push({ label: 'Booking.com Search', url: links.bookingCom, note: 'Check live dates and cancellation options' });
    if (links.makeMyTrip) rows.push({ label: 'MakeMyTrip Hotels', url: links.makeMyTrip, note: 'Search India hotel listings in ' + stay.destination });
    if (links.googleMaps) rows.push({ label: 'Google Maps & Reviews', url: links.googleMaps, note: 'Verify exact pin, directions and photos' });

    var html =
      '<p>Tripsyc does not simulate or fake live room availability. Choose an external booking partner below to check real-time rooms and final prices for <b>' + esc(stay.name) + '</b>:</p>' +
      '<div class="st-booking-list">' + rows.map(function (r) {
        return '<div class="st-booking-item"><div><b>' + esc(r.label) + '</b><br><small class="muted">' + esc(r.note) + '</small></div>' +
          '<a class="btn small pine" target="_blank" rel="noopener" href="' + esc(r.url) + '">Open ↗</a></div>';
      }).join('') + '</div>';

    openModal('Book ' + stay.name, html);
  }

  function openCompareModal() {
    var items = state.compareIds.map(findStayById).filter(Boolean);
    if (items.length < 2) {
      openModal('Compare accommodations', '<p>Select at least <b>2</b> stays using the "Compare" checkbox on stay cards to view them side-by-side.</p>');
      return;
    }
    var nights = (state.query && state.query.nights) || 1;
    function row(label, fn) {
      return '<tr><th>' + esc(label) + '</th>' + items.map(function (s) { return '<td>' + fn(s) + '</td>'; }).join('') + '</tr>';
    }
    var html = '<div class="st-compare-table-wrap"><table class="st-compare-table">' +
      '<thead><tr><th>Feature</th>' + items.map(function (s) { return '<th>' + esc(s.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      row('Category', function (s) { return '<span class="tag idea">' + esc(s.category) + '</span>'; }) +
      row('Source', function (s) { return s.isSample ? 'Sample / Estimated' : 'OpenStreetMap'; }) +
      row('Price / night', function (s) { return '<b>' + money(s.pricePerNight) + '</b> (est.)'; }) +
      row('Total (' + nights + ' nights)', function (s) { return '<b style="color:var(--pine)">' + money(s.pricePerNight * nights) + '</b>'; }) +
      row('Rating', function (s) { return s.rating ? '★ ' + Number(s.rating).toFixed(1) + ' (' + (s.reviewCount || 0) + ' reviews)' : '—'; }) +
      row('Facilities', function (s) { return esc((s.facilities || []).join(', ')); }) +
      row('Nearest attraction', function (s) { return esc(s.nearbyAttraction + (s.distanceKm != null ? ' (' + s.distanceKm + ' km)' : '')); }) +
      row('Address', function (s) { return esc(s.address); }) +
      row('Contact', function (s) { return esc(s.phone || s.website || 'Not listed'); }) +
      row('Actions', function (s) {
        return '<button type="button" class="btn small" data-modal-save="' + esc(s.id) + '">Save to Trip</button>';
      }) +
      '</tbody></table></div>';
    openModal('Compare accommodations (' + items.length + ')', html);
  }

  function saveStayToTrip(stay, tripId) {
    var q = state.query || {};
    var nights = q.nights || 1;
    var payload = {
      tripId: tripId,
      externalId: stay.id,
      name: stay.name,
      category: stay.category,
      destination: stay.destination || q.destination || '',
      address: stay.address || '',
      imageUrl: stay.imageUrl || '',
      pricePerNight: stay.pricePerNight,
      nights: nights,
      adults: q.adults || 2,
      rooms: q.rooms || 1,
      rating: stay.rating,
      reviewCount: stay.reviewCount || 0,
      facilities: stay.facilities || [],
      nearbyAttraction: stay.nearbyAttraction || '',
      distanceKm: stay.distanceKm,
      phone: stay.phone || '',
      website: stay.website || '',
      bookingUrl: stay.bookingUrl || '',
      checkIn: q.checkIn || '',
      checkOut: q.checkOut || '',
      sourceType: stay.sourceType || 'estimated'
    };

    return apiRequest('/stays/saved', {
      method: 'POST',
      body: JSON.stringify(payload)
    }).then(function (result) {
      state.currentTripId = tripId;
      if ($('st-active-trip')) $('st-active-trip').value = tripId;
      return loadSavedStays().then(function () { return result.stay; });
    });
  }

  function openSaveToTripModal(stay) {
    if (!state.trips.length) {
      openModal('Save to My Trip',
        '<p>You do not have any trips yet. Create a trip first so we can attach this stay to it.</p>' +
        '<p style="margin-top:14px"><a class="btn" href="create-trip.html?to=' + encodeURIComponent(stay.destination) + '">Create a trip</a></p>');
      return;
    }

    var options = state.trips.map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (t.id === state.currentTripId ? ' selected' : '') + '>' +
        esc(t.name) + (t.to ? ' · ' + esc(t.to) : '') + '</option>';
    }).join('');
    var nights = (state.query && state.query.nights) || 1;

    var html =
      '<form id="st-save-trip-form" data-stay-id="' + esc(stay.id) + '">' +
        '<p>Save <b>' + esc(stay.name) + '</b> (' + money(stay.pricePerNight) + '/night × ' + nights + ' = <b>' + money(stay.pricePerNight * nights) + '</b>) to your trip:</p>' +
        '<div class="field" style="margin-top:14px">' +
          '<label class="label" for="st-save-trip-select">Select trip</label>' +
          '<select id="st-save-trip-select" name="tripId" required>' + options + '</select>' +
        '</div>' +
        '<div class="field">' +
          '<label class="label" for="st-save-notes">Notes (optional)</label>' +
          '<div class="in"><input type="text" id="st-save-notes" name="notes" maxlength="500" placeholder="Room preference, check-in reminder…"></div>' +
        '</div>' +
        '<p class="st-form-error" id="st-save-error" role="alert" hidden></p>' +
        '<button type="submit" class="btn pine" id="st-save-submit">Save accommodation to trip</button>' +
      '</form>';
    openModal('Save to My Trip', html);
  }

  /* ---------- Event Wiring ---------- */
  $('st-checkin').addEventListener('change', updateNightsUI);
  $('st-checkout').addEventListener('change', updateNightsUI);
  $('st-nights').addEventListener('change', updateCheckoutFromNights);
  form.addEventListener('submit', runSearch);

  document.querySelectorAll('[data-quick-dest]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      $('st-dest').value = btn.getAttribute('data-quick-dest');
      runSearch();
    });
  });

  if ($('st-active-trip')) {
    $('st-active-trip').addEventListener('change', function () {
      state.currentTripId = this.value;
      var openLink = $('st-open-trip-link');
      if (openLink && state.currentTripId) {
        openLink.hidden = false;
        openLink.href = 'trip.html?id=' + encodeURIComponent(state.currentTripId);
      }
      applyTripDefaultsIfEmpty();
      renderCards();
    });
  }

  document.querySelectorAll('.st-cat-pill').forEach(function (pill) {
    pill.addEventListener('click', function () {
      var cat = pill.getAttribute('data-cat');
      state.selectedCategory = cat;
      document.querySelectorAll('.st-cat-pill').forEach(function (p) {
        p.classList.toggle('on', p.getAttribute('data-cat') === cat);
      });
      $('flt-type').value = cat;
      applyFilters();
    });
  });

  $('flt-type').addEventListener('change', function () {
    state.selectedCategory = this.value;
    document.querySelectorAll('.st-cat-pill').forEach(function (p) {
      p.classList.toggle('on', p.getAttribute('data-cat') === state.selectedCategory);
    });
    applyFilters();
  });

  ['flt-min-price', 'flt-max-price', 'flt-rating', 'flt-sort'].forEach(function (id) {
    $(id).addEventListener('input', applyFilters);
    $(id).addEventListener('change', applyFilters);
  });
  document.querySelectorAll('input[name="fac"]').forEach(function (cb) {
    cb.addEventListener('change', applyFilters);
  });

  $('st-reset-filters').addEventListener('click', function () {
    state.selectedCategory = 'All';
    document.querySelectorAll('.st-cat-pill').forEach(function (p) {
      p.classList.toggle('on', p.getAttribute('data-cat') === 'All');
    });
    $('flt-type').value = 'All';
    $('flt-min-price').value = '';
    $('flt-max-price').value = '';
    $('flt-rating').value = '0';
    $('flt-sort').value = 'recommended';
    document.querySelectorAll('input[name="fac"]').forEach(function (cb) { cb.checked = false; });
    applyFilters();
  });

  $('st-grid').addEventListener('change', function (e) {
    var cb = e.target.closest('input[data-compare]');
    if (!cb) return;
    var id = cb.getAttribute('data-compare');
    if (cb.checked) {
      if (state.compareIds.length >= 4) {
        cb.checked = false;
        alert('You can compare up to 4 accommodations at once.');
        return;
      }
      if (state.compareIds.indexOf(id) < 0) state.compareIds.push(id);
    } else {
      state.compareIds = state.compareIds.filter(function (x) { return x !== id; });
    }
    updateCompareTray();
  });

  $('st-grid').addEventListener('click', function (e) {
    var detBtn = e.target.closest('[data-details]');
    if (detBtn) {
      var s1 = findStayById(detBtn.getAttribute('data-details'));
      if (s1) openDetailsModal(s1);
      return;
    }
    var bookBtn = e.target.closest('[data-book]');
    if (bookBtn) {
      var s2 = findStayById(bookBtn.getAttribute('data-book'));
      if (s2) openBookingModal(s2);
      return;
    }
    var saveBtn = e.target.closest('[data-save-stay]');
    if (saveBtn) {
      var s3 = findStayById(saveBtn.getAttribute('data-save-stay'));
      if (s3) openSaveToTripModal(s3);
    }
  });

  $('st-saved-list').addEventListener('click', function (e) {
    var rm = e.target.closest('[data-remove-saved]');
    if (!rm) return;
    var id = rm.getAttribute('data-remove-saved');
    apiRequest('/stays/saved/' + encodeURIComponent(id), { method: 'DELETE' }).then(function () {
      return loadSavedStays();
    }).catch(function (err) {
      alert(err.message || 'Could not remove saved stay.');
    });
  });

  $('st-compare-clear').addEventListener('click', function () {
    state.compareIds = [];
    document.querySelectorAll('input[data-compare]').forEach(function (cb) { cb.checked = false; });
    updateCompareTray();
  });
  $('st-compare-open').addEventListener('click', openCompareModal);

  $('st-modal-close').addEventListener('click', closeModal);
  $('st-modal-backdrop').addEventListener('click', function (e) {
    if (e.target === $('st-modal-backdrop')) closeModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('st-modal-backdrop').hidden) closeModal();
  });

  $('st-modal-body').addEventListener('click', function (e) {
    var mb = e.target.closest('[data-modal-book]');
    if (mb) {
      var s1 = findStayById(mb.getAttribute('data-modal-book'));
      if (s1) openBookingModal(s1);
      return;
    }
    var ms = e.target.closest('[data-modal-save]');
    if (ms) {
      var s2 = findStayById(ms.getAttribute('data-modal-save'));
      if (s2) openSaveToTripModal(s2);
    }
  });

  $('st-modal-body').addEventListener('submit', function (e) {
    var saveForm = e.target.closest('#st-save-trip-form');
    if (saveForm) {
      e.preventDefault();
      var stay = findStayById(saveForm.getAttribute('data-stay-id'));
      if (!stay) return;
      var tripId = saveForm.elements['tripId'].value;
      var notes = saveForm.elements['notes'].value.trim();
      var payloadStay = Object.assign({}, stay, { notes: notes });
      var submitBtn = $('st-save-submit');
      var errEl = $('st-save-error');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Saving accommodation…'; }
      if (errEl) errEl.hidden = true;
      saveStayToTrip(payloadStay, tripId).then(function (savedStay) {
        closeModal();
        setStayFeedback('Accommodation saved to your trip. ' + savedStay.nights + ' night' + (savedStay.nights === 1 ? '' : 's') + ' · ' + money(savedStay.totalPrice) + ' added to trip expenses.', 'success');
      }).catch(function (err) {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Save accommodation to trip'; }
        if (errEl) { errEl.textContent = err.message || 'Could not save stay to trip.'; errEl.hidden = false; }
      });
      return;
    }

    var revForm = e.target.closest('#st-review-form');
    if (revForm) {
      e.preventDefault();
      var stayId = revForm.getAttribute('data-stay-id');
      var stayObj = findStayById(stayId);
      if (!stayObj) return;
      var rating = Number(revForm.elements['rating'].value) || 5;
      var comment = revForm.elements['comment'].value.trim();
      apiRequest('/stays/' + encodeURIComponent(stayId) + '/reviews', {
        method: 'POST',
        body: JSON.stringify({
          stayName: stayObj.name,
          destination: stayObj.destination,
          rating: rating,
          comment: comment
        })
      }).then(function (res) {
        stayObj.rating = res.rating;
        stayObj.reviewCount = res.reviewCount;
        stayObj.reviews = res.reviews || [];
        stayObj.ratingEstimated = false;
        applyFilters();
        openDetailsModal(stayObj);
      }).catch(function (err) {
        alert(err.message || 'Could not post review.');
      });
    }
  });

  /* ---------- Boot ---------- */
  populateDestinationDatalist();
  setDefaultDates();
  refreshTripsUI(readLocalState());
  loadSavedStays();
  var initialParams = new URLSearchParams(location.search);
  if (initialParams.get('to') || initialParams.get('destination')) {
    $('st-dest').value = initialParams.get('to') || initialParams.get('destination');
    runSearch();
  }

  document.addEventListener('tripsyc:state-ready', function (ev) {
    refreshTripsUI(ev.detail || readLocalState());
    loadSavedStays();
    if (initialParams.get('to') || initialParams.get('destination')) runSearch();
  });
})();
