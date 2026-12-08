/* Dashboard-only metrics; reads the existing authenticated state and Eco API. */
(function () {
  'use strict';
  var API = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  var section = document.querySelector('.dashboard-insights');
  if (!section) return;
  var $ = function (id) { return document.getElementById(id); };
  var format = function (value, digits) { return Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: digits == null ? 0 : digits }); };
  var escapeHtml = function (value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function renderTripStats(state) {
    var trips = state && Array.isArray(state.trips) ? state.trips : [];
    var expenses = trips.reduce(function (sum, trip) {
      return sum + (Array.isArray(trip.expenses) ? trip.expenses.reduce(function (subtotal, expense) { return subtotal + (Number(expense.amount) || 0); }, 0) : 0);
    }, 0);
    $('overview-trips').textContent = format(trips.length);
    $('overview-expenses').textContent = '₹' + format(expenses, 0);
  }

  function renderChart(rows) {
    var target = $('dashboard-carbon-chart');
    var months = Array.isArray(rows) ? rows.slice(-6) : [];
    if (!months.length) {
      target.innerHTML = '<span class="chart-loading">Your monthly impact will appear after you add a travel activity.</span>';
      target.setAttribute('aria-label', 'No carbon activity recorded yet');
      return;
    }
    var max = Math.max.apply(null, months.map(function (row) { return Number(row.emissionsKg) || 0; }).concat([1]));
    target.innerHTML = months.map(function (row) {
      var value = Math.max(0, Number(row.emissionsKg) || 0);
      var height = value ? Math.max(6, value / max * 100) : 0;
      var month = String(row.month || 'Month').slice(0, 3);
      return '<div class="carbon-bar-column" title="' + escapeHtml(month) + ': ' + format(value, 1) + ' kg CO₂e" aria-label="' + escapeHtml(month) + ': ' + format(value, 1) + ' kilograms CO₂e"><div class="carbon-bar" style="--bar-height:' + height + '%"></div><span>' + escapeHtml(month) + '</span></div>';
    }).join('');
    target.setAttribute('aria-label', 'Monthly carbon emissions for the last ' + months.length + ' months');
  }

  function loadEcoStats() {
    return fetch(API + '/eco/analytics', { credentials: 'include' }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        if (!response.ok) throw new Error(body.error || 'Could not load impact metrics.');
        return body;
      });
    }).then(function (result) {
      var summary = result.summary || {};
      $('overview-emissions').textContent = format(summary.totalEmissions, 1);
      $('overview-score').textContent = format(summary.score);
      renderChart(result.monthlyCarbon);
    }).catch(function () {
      $('overview-emissions').textContent = '—';
      $('overview-score').textContent = '—';
      renderChart([]);
    }).finally(function () {
      section.setAttribute('aria-busy', 'false');
    });
  }

  document.addEventListener('tripsyc:state-ready', function (event) {
    renderTripStats(event.detail);
    loadEcoStats();
  }, { once: true });

  /* Show cached totals immediately while the existing session request is resolving. */
  try {
    var cached = JSON.parse(localStorage.getItem('tripsync_data_v1') || 'null');
    if (cached) renderTripStats(cached);
  } catch (error) {}
})();
