(function () {
  'use strict';

  var API_BASE = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  var form = document.getElementById('smart-planner-form');
  if (!form) return;
  var resultsEl = document.getElementById('planner-results');
  var optionsEl = document.getElementById('planner-options');
  var statusEl = document.getElementById('planner-status');
  var loadingEl = document.getElementById('planner-loading');
  var selectedId = 'budget';
  var planResult = null;
  var requestInput = null;
  var saveBusy = false;

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }
  function money(value) { return '₹' + (Number(value) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 }); }
  function request(path, options) {
    options = options || {};
    return fetch(API_BASE + path, {
      method: options.method || 'GET',
      credentials: 'include',
      headers: options.body ? { 'Content-Type': 'application/json' } : {},
      body: options.body,
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        if (!response.ok) { var error = new Error(body.error || 'The request failed.'); error.status = response.status; throw error; }
        return body;
      });
    });
  }
  function setStatus(message) {
    statusEl.textContent = message || '';
    statusEl.hidden = !message;
  }
  function optionCard(option, travellers) {
    var expenses = option.estimatedExpenses || {};
    var itinerary = (option.itinerary || []).map(function (day) {
      var places = (day.places || []).map(escapeHTML).join(' · ');
      var dining = (day.restaurants || []).map(escapeHTML).join(' · ');
      return '<article class="planner-day"><h4>Day ' + Number(day.day) + ' · ' + escapeHTML(day.theme) + '</h4>' +
        '<p><b>Morning:</b> ' + escapeHTML(day.morning) + '</p><p><b>Afternoon:</b> ' + escapeHTML(day.afternoon) + '</p>' +
        '<p><b>Evening:</b> ' + escapeHTML(day.evening) + '</p><p><b>Places:</b> ' + places + '</p>' +
        '<p><b>Food:</b> ' + dining + '</p><p><b>Best time:</b> ' + escapeHTML(day.bestTime) + '</p></article>';
    }).join('');
    var hotels = (option.recommendedHotels || []).map(function (hotel) {
      return '<li><b>' + escapeHTML(hotel.name) + '</b> · ' + escapeHTML(hotel.type) + ' near ' + escapeHTML(hotel.area) +
        ' (' + money(hotel.estimatedNightlyCost) + '/night estimate)</li>';
    }).join('');
    var transport = (option.transportSuggestions || []).map(function (item) { return '<li>' + escapeHTML(item) + '</li>'; }).join('');
    var notes = (option.notes || []).map(function (item) { return '<li>' + escapeHTML(item) + '</li>'; }).join('');
    var perPerson = Math.round(Number(option.estimatedTotal) || 0);
    return '<article class="planner-option' + (option.id === selectedId ? ' selected' : '') + '" data-option="' + escapeHTML(option.id) + '">' +
      '<div class="planner-option-head"><h3>' + escapeHTML(option.title) + '</h3><p>' + escapeHTML(option.summary) + '</p>' +
      '<strong class="planner-price">' + money(perPerson) + ' <small>/ person · ' + money(perPerson * travellers) + ' for group</small></strong></div>' +
      '<div class="planner-option-body"><div class="planner-stat-grid">' +
      '<div class="planner-stat"><small>Emissions / traveller</small><b>~' + escapeHTML(option.estimatedCo2KgPerTraveller) + ' kg CO₂e</b></div>' +
      '<div class="planner-stat"><small>Accommodation (' + escapeHTML(option.itinerary.length ? Math.max(0, option.itinerary.length - 1) : 0) + ' nights)</small><b>' + money(expenses.accommodation) + '</b></div>' +
      '<div class="planner-stat"><small>Transport estimate</small><b>' + money(expenses.transport) + '</b></div>' +
      '<div class="planner-stat"><small>Food estimate</small><b>' + money(expenses.food) + '</b></div></div>' +
      '<h4 class="planner-subhead">Day-by-day plan</h4>' + itinerary +
      '<h4 class="planner-subhead">Stay ideas</h4><ul class="planner-list">' + hotels + '</ul>' +
      '<h4 class="planner-subhead">Getting around</h4><ul class="planner-list">' + transport + '</ul>' +
      '<p class="planner-day"><b>Good times to visit:</b> ' + escapeHTML(option.bestTimesToVisit) + '</p>' +
      '<ul class="planner-list">' + notes + '</ul>' +
      '<button class="btn small select-plan" type="button" data-select-plan="' + escapeHTML(option.id) + '">' + (option.id === selectedId ? 'Selected' : 'Choose this plan') + '</button></div></article>';
  }
  function renderOptions() {
    var travellers = Number(requestInput.travellers) || 1;
    optionsEl.innerHTML = planResult.options.map(function (option) { return optionCard(option, travellers); }).join('');
    document.getElementById('planner-source').textContent = planResult.source === 'ai' ? 'AI-assisted suggestions' : 'Guided suggestions';
    document.getElementById('planner-notice').textContent = planResult.notice || '';
    var selected = planResult.options.find(function (option) { return option.id === selectedId; });
    document.getElementById('planner-selected-label').textContent = selected ? selected.title + ' selected · save it to My Trips when ready.' : '';
    resultsEl.hidden = false;
  }

  optionsEl.addEventListener('click', function (event) {
    var button = event.target.closest('[data-select-plan]');
    if (!button) return;
    selectedId = button.getAttribute('data-select-plan');
    renderOptions();
  });
  form.elements.scope.addEventListener('change', function () {
    if (form.elements.scope.value === 'India') form.elements.country.value = 'India';
    else if (form.elements.country.value === 'India') form.elements.country.value = '';
    form.elements.country.placeholder = form.elements.scope.value === 'India' ? 'India' : 'Country';
  });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    requestInput = {
      scope: form.elements.scope.value,
      country: form.elements.country.value.trim(),
      state: form.elements.state.value.trim(),
      startLocation: form.elements.startLocation.value.trim(),
      destination: form.elements.destination.value.trim(),
      travelDate: form.elements.travelDate.value,
      days: Number(form.elements.days.value),
      travellers: Number(form.elements.travellers.value),
      budget: Number(form.elements.budget.value) || 0,
      transport: form.elements.transport.value,
      preferences: form.elements.preferences.value.trim(),
    };
    setStatus('');
    loadingEl.hidden = false;
    document.getElementById('planner-submit').disabled = true;
    resultsEl.hidden = true;
    request('/planner/generate', { method: 'POST', body: JSON.stringify(requestInput) }).then(function (result) {
      planResult = result;
      selectedId = 'budget';
      renderOptions();
      resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (error) {
      if (error.status === 401) { location.href = 'login.html?next=planner.html'; return; }
      setStatus(error.message || 'Could not create plan options. Please try again.');
    }).finally(function () {
      loadingEl.hidden = true;
      document.getElementById('planner-submit').disabled = false;
    });
  });

  document.getElementById('planner-save').addEventListener('click', function () {
    if (!planResult || !requestInput || saveBusy) return;
    var option = planResult.options.find(function (item) { return item.id === selectedId; });
    if (!option) return;
    saveBusy = true;
    var button = document.getElementById('planner-save');
    button.disabled = true;
    button.textContent = 'Saving your trip…';
    var start = new Date(requestInput.travelDate + 'T12:00:00');
    var end = new Date(start);
    end.setDate(end.getDate() + requestInput.days - 1);
    var endDate = [end.getFullYear(), String(end.getMonth() + 1).padStart(2, '0'), String(end.getDate()).padStart(2, '0')].join('-');
    var tripId = 'smart-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var stops = [];
    option.itinerary.forEach(function (day) {
      [['09:00', 'Morning', day.morning], ['13:00', 'Afternoon', day.afternoon], ['17:00', 'Evening', day.evening]].forEach(function (slot) {
        stops.push({ id: tripId + '-d' + day.day + '-' + slot[1].toLowerCase(), day: day.day, time: slot[0], what: slot[1] + ': ' + day.theme, notes: slot[2] });
      });
    });
    var trip = {
      id: tripId,
      name: 'Trip to ' + requestInput.destination,
      from: requestInput.startLocation + ' · ' + requestInput.country + (requestInput.state ? ' · ' + requestInput.state : ''),
      to: requestInput.destination,
      start: requestInput.travelDate,
      end: endDate,
      size: requestInput.travellers,
      tier: option.id === 'budget' ? 'backpacker' : option.id === 'luxury' ? 'luxe' : 'comfort',
      budget: Math.round(option.estimatedTotal),
      moods: requestInput.preferences ? requestInput.preferences.split(',').map(function (value) { return value.trim().slice(0, 500); }).filter(Boolean).slice(0, 30) : [],
      perm: 'everyone',
      notes: 'Smart plan selected: ' + option.title + '. Estimates are for planning only; verify current details before travel.',
      code: requestInput.destination.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 3).padEnd(3, 'X') + '-' + Math.floor(1000 + Math.random() * 9000),
      created: Date.now(),
      stops: stops,
      ideas: [], polls: [], expenses: [], packing: [], checks: {}, tasks: [], announcements: [], crew: [],
      plannerPlan: { inputs: requestInput, selectedOption: option, source: planResult.source, notice: planResult.notice },
    };
    request('/trips', { method: 'POST', body: JSON.stringify(trip) }).then(function (result) {
      location.href = 'trip.html?id=' + encodeURIComponent(result.trip.id);
    }).catch(function (error) {
      setStatus(error.message || 'Could not save this trip. Please try again.');
      button.disabled = false;
      button.textContent = 'Save selected trip';
      saveBusy = false;
    });
  });

  var dateInput = form.elements.travelDate;
  var today = new Date();
  dateInput.min = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
  var defaultDate = new Date(today);
  defaultDate.setDate(defaultDate.getDate() + 7);
  dateInput.value = [defaultDate.getFullYear(), String(defaultDate.getMonth() + 1).padStart(2, '0'), String(defaultDate.getDate()).padStart(2, '0')].join('-');
  request('/auth/me').catch(function (error) {
    if (error.status === 401) location.href = 'login.html?next=planner.html';
  });
})();
