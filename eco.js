(function () {
  'use strict';

  var API = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  var $ = function (id) { return document.getElementById(id); };

  var EMISSION_FACTORS = {
    walking: { label: 'Walking', factor: 0 },
    bicycle: { label: 'Bicycle', factor: 0 },
    train: { label: 'Train', factor: 0.035 },
    bus: { label: 'Bus / Coach', factor: 0.068 },
    car: { label: 'Car', factor: 0.12 },
    flight: { label: 'Flight', factor: 0.195 },
  };

  var lastCalculation = null;
  var userTrips = [];

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function formatNum(value, digits) {
    return Number(value || 0).toLocaleString('en-IN', {
      maximumFractionDigits: digits == null ? 1 : digits,
    });
  }

  function showNotice(message, kind) {
    var el = $('eco-notice');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.textContent = message;
    el.setAttribute('data-kind', kind || 'info');
    el.hidden = false;
  }

  async function apiJson(path, options) {
    var response = await fetch(API + path, Object.assign({
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    }, options || {}));
    var body = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      var err = new Error(body.error || 'Request failed.');
      err.status = response.status;
      throw err;
    }
    return body;
  }

  function renderMonthlyChart(rows) {
    var target = $('eco-monthly-chart');
    if (!target) return;
    var months = Array.isArray(rows) ? rows.slice(-6) : [];
    if (!months.length) {
      target.innerHTML = '<span class="chart-loading">No monthly emissions recorded yet. Add a trip or log a journey above.</span>';
      return;
    }
    var max = Math.max.apply(null, months.map(function (r) { return Number(r.emissionsKg) || 0; }).concat([1]));
    target.innerHTML = months.map(function (row) {
      var value = Math.max(0, Number(row.emissionsKg) || 0);
      var height = value ? Math.max(6, (value / max) * 100) : 0;
      var month = String(row.month || 'Month').slice(0, 3);
      return '<div class="carbon-bar-column" title="' + escapeHtml(month) + ': ' + formatNum(value, 1) + ' kg CO₂e">' +
        '<div class="carbon-bar" style="--bar-height:' + height + '%"></div>' +
        '<span>' + escapeHtml(month) + '</span>' +
        '</div>';
    }).join('');
  }

  function renderModeChart(rows) {
    var target = $('eco-mode-chart');
    if (!target) return;
    var list = Array.isArray(rows) ? rows : [];
    if (!list.length) {
      target.innerHTML = '<p class="muted">No transport mode data recorded yet.</p>';
      return;
    }
    var max = Math.max.apply(null, list.map(function (r) { return Number(r.emissionsKg) || 0; }).concat([1]));
    target.innerHTML = list.map(function (row) {
      var pct = row.emissionsKg > 0 ? Math.max(5, (row.emissionsKg / max) * 100) : 2;
      return '<div class="eco-mode-row">' +
        '<div class="eco-mode-row-head">' +
          '<span>' + escapeHtml(row.label) + ' (' + formatNum(row.distanceKm, 0) + ' km)</span>' +
          '<span>' + formatNum(row.emissionsKg, 1) + ' kg CO₂e</span>' +
        '</div>' +
        '<div class="eco-mode-track"><div class="eco-mode-fill" style="width:' + pct + '%"></div></div>' +
      '</div>';
    }).join('');
  }

  function renderTripList(trips) {
    var target = $('eco-trip-list');
    var countEl = $('eco-trips-count');
    if (!target) return;
    var list = Array.isArray(trips) ? trips : [];
    if (countEl) countEl.textContent = list.length + (list.length === 1 ? ' trip' : ' trips');
    if (!list.length) {
      target.innerHTML = '<p class="muted">No trips or journeys recorded yet. Create a trip or calculate a route above.</p>';
      return;
    }
    target.innerHTML = list.map(function (item) {
      return '<div class="eco-trip-row">' +
        '<div>' +
          '<div class="eco-trip-title">' + escapeHtml(item.tripName || item.destination) + '</div>' +
          '<div class="eco-trip-route">' + escapeHtml(item.origin) + ' → ' + escapeHtml(item.destination) + ' · ' + formatNum(item.distanceKm, 0) + ' km · ' + formatNum(item.travellers, 0) + ' traveller(s)</div>' +
        '</div>' +
        '<div class="eco-stat-cell"><span>Mode</span><span class="eco-badge">' + escapeHtml(item.transportLabel || item.transportMode) + '</span></div>' +
        '<div class="eco-stat-cell"><span>Emissions</span><strong>' + formatNum(item.emissionsKg, 1) + ' kg</strong></div>' +
        '<div class="eco-stat-cell"><span>Saved vs Flight</span><strong>' + formatNum(item.savedKg, 1) + ' kg</strong></div>' +
        '<div class="eco-stat-cell"><span>Eco Score</span><strong>' + formatNum(item.ecoScore, 0) + ' / 100</strong></div>' +
        '<div class="eco-stat-cell"><span>Source</span><small class="muted">' + escapeHtml(item.source) + '</small></div>' +
      '</div>';
    }).join('');
  }

  function renderActivities(activities) {
    var target = $('eco-activity-list');
    var countEl = $('eco-activities-count');
    if (!target) return;
    var list = Array.isArray(activities) ? activities : [];
    if (countEl) countEl.textContent = list.length + ' logged';
    if (!list.length) {
      target.innerHTML = '<p class="muted">No saved calculator activities yet. Use the calculator above and click "Save to my impact".</p>';
      return;
    }
    target.innerHTML = list.map(function (act) {
      return '<div class="eco-activity-row">' +
        '<div>' +
          '<div class="eco-trip-title">' + escapeHtml(act.title) + '</div>' +
          '<div class="eco-trip-route">' + formatNum(act.effectiveDistanceKm, 0) + ' km (' + (act.roundTrip ? 'round trip' : 'one-way') + ') · ' + formatNum(act.travellers, 0) + ' traveller(s)</div>' +
        '</div>' +
        '<div class="eco-stat-cell"><span>Mode</span><span class="eco-badge">' + escapeHtml(act.transportLabel) + '</span></div>' +
        '<div class="eco-stat-cell"><span>Emissions</span><strong>' + formatNum(act.emissionsKg, 1) + ' kg</strong></div>' +
        '<div class="eco-stat-cell"><span>Saved</span><strong>' + formatNum(act.savedKg, 1) + ' kg</strong></div>' +
        '<div class="eco-stat-cell"><span>Eco Score</span><strong>' + formatNum(act.ecoScore, 0) + ' / 100</strong></div>' +
        '<button type="button" class="eco-del-btn" data-delete-activity="' + escapeHtml(act.id) + '">Remove</button>' +
      '</div>';
    }).join('');
  }

  function renderAnalytics(data) {
    var summary = data.summary || {};
    $('eco-total-co2').textContent = formatNum(summary.totalEmissions, 1);
    $('eco-saved-co2').textContent = formatNum(summary.co2SavedKg, 1);
    $('eco-trees').textContent = formatNum(summary.treesEquivalent, 1);
    $('eco-score').textContent = formatNum(summary.score, 0);

    $('eco-total-sub').textContent = summary.tripCount
      ? 'Across ' + summary.tripCount + ' trip(s) & ' + formatNum(summary.totalDistanceKm, 0) + ' km'
      : 'Add a trip or log a journey to see totals';
    $('eco-trees-sub').textContent = summary.treesSavedEquivalent > 0
      ? formatNum(summary.treesSavedEquivalent, 1) + ' trees/yr saved by avoiding flights'
      : 'Annual absorption needed to offset';

    renderMonthlyChart(data.monthlyCarbon);
    renderModeChart(data.modeBreakdown);
    renderTripList(data.tripEmissions);
    renderActivities(data.activities);
  }

  function populateTripSelect(trips) {
    var select = $('eco-trip-select');
    if (!select) return;
    userTrips = Array.isArray(trips) ? trips : [];
    var current = select.value;
    select.innerHTML = '<option value="">Standalone calculation</option>' +
      userTrips.map(function (t) {
        var label = (t.name || t.to || 'Trip') + (t.to ? ' (' + (t.from || 'Origin') + ' → ' + t.to + ')' : '');
        return '<option value="' + escapeHtml(t.id) + '">' + escapeHtml(label) + '</option>';
      }).join('');
    if (current) select.value = current;
  }

  function renderCalculationResult(calc) {
    lastCalculation = calc;
    $('eco-calc-result').hidden = false;
    $('eco-save-btn').disabled = false;

    $('res-emissions').textContent = formatNum(calc.emissionsKg, 1) + ' kg CO₂e';
    $('res-per-traveller').textContent = formatNum(calc.perTravellerKg, 1) + ' kg per traveller';
    $('res-distance').textContent = formatNum(calc.effectiveDistanceKm, 0) + ' km';
    $('res-distance-source').textContent = (calc.roundTrip ? 'Round trip' : 'One-way') + ' (' + calc.distanceSource + ')';
    $('res-saved').textContent = formatNum(calc.savedKg, 1) + ' kg CO₂e';
    $('res-trees').textContent = formatNum(calc.treesEquivalent, 1) + ' trees/yr to offset';
    $('res-score').textContent = formatNum(calc.ecoScore, 0) + ' / 100';
    $('res-mode-label').textContent = calc.transportLabel + ' (' + calc.emissionFactor + ' kg/km)';

    var compareEl = $('res-compare-bars');
    if (compareEl) {
      compareEl.innerHTML = Object.keys(EMISSION_FACTORS).map(function (mode) {
        var info = EMISSION_FACTORS[mode];
        var kg = Math.round(calc.effectiveDistanceKm * info.factor * calc.travellers * 10) / 10;
        var selected = mode === calc.transportMode ? ' is-selected' : '';
        return '<div class="eco-compare-pill' + selected + '">' +
          '<span>' + escapeHtml(info.label) + '</span>' +
          '<strong>' + formatNum(kg, 1) + ' kg</strong>' +
        '</div>';
      }).join('');
    }
  }

  async function loadDashboardData() {
    try {
      var [analytics, tripsRes] = await Promise.all([
        apiJson('/eco/analytics'),
        apiJson('/trips').catch(function () { return { trips: [] }; }),
      ]);
      populateTripSelect(tripsRes.trips || []);
      renderAnalytics(analytics);
      showNotice('', '');
    } catch (err) {
      if (err && err.status === 401) {
        showNotice('Please log in to view your personal Eco & Impact analytics and save calculations.', 'error');
        renderMonthlyChart([]);
        renderTripList([]);
      } else {
        showNotice(err.message || 'Could not load Eco & Impact data.', 'error');
      }
    }
  }

  function bindEvents() {
    var tripSelect = $('eco-trip-select');
    if (tripSelect) {
      tripSelect.addEventListener('change', function () {
        var trip = userTrips.find(function (t) { return t.id === tripSelect.value; });
        if (!trip) return;
        if (trip.from) $('eco-origin').value = trip.from;
        if (trip.to) $('eco-destination').value = trip.to;
        if (trip.size) $('eco-travellers').value = trip.size;
        if (trip.start) $('eco-date').value = trip.start;
      });
    }

    var form = $('eco-calc-form');
    if (form) {
      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        showNotice('', '');
        var payload = {
          origin: $('eco-origin').value.trim(),
          destination: $('eco-destination').value.trim(),
          distanceKm: $('eco-distance').value ? Number($('eco-distance').value) : undefined,
          transportMode: $('eco-mode').value,
          travellers: Number($('eco-travellers').value) || 1,
          roundTrip: $('eco-roundtrip').checked,
        };
        try {
          var res = await apiJson('/eco/calculate', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          if (res.calculation) {
            if (!$('eco-distance').value && res.calculation.distanceKm) {
              $('eco-distance').value = res.calculation.distanceKm;
            }
            renderCalculationResult(res.calculation);
          }
        } catch (err) {
          showNotice(err.message || 'Could not calculate emissions.', 'error');
        }
      });
    }

    var saveBtn = $('eco-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', async function () {
        if (!lastCalculation) return;
        saveBtn.disabled = true;
        var origin = $('eco-origin').value.trim() || lastCalculation.origin || 'Origin';
        var dest = $('eco-destination').value.trim() || lastCalculation.destination || 'Destination';
        var title = origin && dest ? origin + ' → ' + dest : 'Eco journey';
        var payload = {
          tripId: $('eco-trip-select').value || null,
          title: title,
          origin: origin,
          destination: dest,
          distanceKm: lastCalculation.distanceKm,
          transportMode: lastCalculation.transportMode,
          travellers: lastCalculation.travellers,
          roundTrip: lastCalculation.roundTrip,
          travelDate: $('eco-date').value || '',
        };
        try {
          await apiJson('/eco/activities', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          showNotice('Saved "' + title + '" to your Eco & Impact log.', 'success');
          await loadDashboardData();
        } catch (err) {
          showNotice(err.message || 'Could not save activity.', 'error');
          saveBtn.disabled = false;
        }
      });
    }

    var activityList = $('eco-activity-list');
    if (activityList) {
      activityList.addEventListener('click', async function (event) {
        var btn = event.target.closest('[data-delete-activity]');
        if (!btn) return;
        var id = btn.getAttribute('data-delete-activity');
        try {
          await apiJson('/eco/activities/' + encodeURIComponent(id), { method: 'DELETE' });
          showNotice('Removed saved eco activity.', 'success');
          await loadDashboardData();
        } catch (err) {
          showNotice(err.message || 'Could not remove activity.', 'error');
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindEvents();
    loadDashboardData();
  });
})();
