/* ==========================================================
   Tripsyc — command-centre.js
   Interactive Travel Command Centre mounted inside trip.html.
   Reuses the active trip's destination, itinerary stops, and
   optional saved Smart Planner itinerary. Uses Leaflet + OSM,
   backed by /api/command-centre (Nominatim / OSRM / Overpass).
   ========================================================== */
(function () {
  'use strict';

  var DAY_COLORS = ['#264653', '#c44536', '#2d6a4f', '#d97706', '#6b4c9a', '#0077b6'];
  var state = {
    trip: null,
    map: null,
    stopLayer: null,
    routeLayer: null,
    nearbyLayer: null,
    destCoords: null,
    activeDay: 'all',
    profile: 'driving',
    nearbyMode: 'none',
    resolvedStops: [],
    nearbyPlaces: [],
    selectedId: null,
    routeReqSeq: 0,
    nearbyReqSeq: 0,
    bootedForTrip: null
  };

  function apiBase() {
    return String(window.TRIPSYNC_API_BASE || '/api').replace(/\/+$/, '');
  }

  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function fmtDuration(min) {
    var m = Math.max(0, Math.round(Number(min) || 0));
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60);
    var rem = m % 60;
    return rem ? h + 'h ' + rem + 'm' : h + 'h';
  }

  function getStoredTrip() {
    try {
      var data = JSON.parse(localStorage.getItem('tripsync_data_v1'));
      if (!data || !Array.isArray(data.trips)) return null;
      var params = new URLSearchParams(window.location.search);
      var wanted = params.get('id') || data.current;
      return data.trips.find(function (t) { return t.id === wanted; }) || data.trips[0] || null;
    } catch (e) {
      return null;
    }
  }

  function collectStops(trip) {
    if (!trip) return [];
    var stops = Array.isArray(trip.stops) ? trip.stops.map(function (s, idx) {
      return {
        id: s.id || ('stop-' + idx),
        day: Number(s.day) || 1,
        time: s.time || '',
        name: s.what || s.activity || '',
        notes: s.notes || '',
        source: 'itinerary'
      };
    }).filter(function (s) { return s.name.trim(); }) : [];

    // Reuse saved smart planner places if no manual stops were added yet
    if (!stops.length && trip.plannerPlan && Array.isArray(trip.plannerPlan.itinerary)) {
      trip.plannerPlan.itinerary.forEach(function (d) {
        var dayNum = Number(d.day) || 1;
        var places = Array.isArray(d.places) ? d.places : [];
        places.forEach(function (p, i) {
          var clean = String(p || '').trim();
          if (!clean || /verify locally/i.test(clean)) return;
          stops.push({
            id: 'plan-' + dayNum + '-' + i,
            day: dayNum,
            time: '',
            name: clean,
            notes: d.theme || '',
            source: 'planner'
          });
        });
      });
    }

    stops.sort(function (a, b) {
      if (a.day !== b.day) return a.day - b.day;
      return (a.time || '99:99').localeCompare(b.time || '99:99');
    });
    return stops;
  }

  function makePin(cls, text) {
    return L.divIcon({
      className: '',
      html: '<span class="cc-pin ' + cls + '">' + esc(text) + '</span>',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -14]
    });
  }

  function setStatus(root, msg, bad) {
    var el = root.querySelector('[data-cc="status"]');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'cc-status' + (bad ? ' bad' : '');
  }

  function renderDetail(root, item) {
    var box = root.querySelector('[data-cc="detail"]');
    if (!box) return;
    if (!item) {
      box.innerHTML =
        '<span class="label">Place inspector</span>' +
        '<h3>Select a marker</h3>' +
        '<p class="muted">Click any itinerary stop, destination pin, attraction, or restaurant on the map to view details.</p>';
      return;
    }

    var badgeCls = item.kind === 'restaurant' ? 'food' : item.kind === 'attraction' ? 'attraction' : 'stop';
    var badgeLabel = item.kind === 'restaurant' ? 'Restaurant' : item.kind === 'attraction' ? 'Attraction' : (item.kind === 'destination' ? 'Destination' : 'Day ' + item.day + ' Stop');
    var html =
      '<span class="label">Place inspector</span>' +
      '<div class="cc-detail-meta"><span class="cc-badge ' + badgeCls + '">' + esc(badgeLabel) + '</span>' +
      (item.type ? '<span class="cc-badge">' + esc(item.type) + '</span>' : '') + '</div>' +
      '<h3>' + esc(item.name) + '</h3>';

    if (item.time) html += '<p><b>Time:</b> ' + esc(item.time) + '</p>';
    if (item.notes) html += '<p>' + esc(item.notes) + '</p>';
    if (item.address) html += '<p><b>Address:</b> ' + esc(item.address) + '</p>';
    if (item.cuisine) html += '<p><b>Cuisine:</b> ' + esc(item.cuisine) + '</p>';
    if (item.openingHours) html += '<p><b>Hours:</b> ' + esc(item.openingHours) + '</p>';
    if (item.phone) html += '<p><b>Phone:</b> ' + esc(item.phone) + '</p>';
    if (typeof item.distanceKm === 'number') html += '<p><b>From centre:</b> ' + item.distanceKm.toFixed(1) + ' km</p>';
    if (item.approx) html += '<p class="muted"><em>Mapped to the destination area (exact venue coordinates were unavailable).</em></p>';

    var links = [];
    if (item.website) links.push('<a class="btn small alt" href="' + esc(item.website) + '" target="_blank" rel="noopener noreferrer">Website ↗</a>');
    if (item.osmUrl) links.push('<a class="btn small alt" href="' + esc(item.osmUrl) + '" target="_blank" rel="noopener noreferrer">OpenStreetMap ↗</a>');
    else if (typeof item.lat === 'number' && typeof item.lon === 'number') {
      links.push('<a class="btn small alt" href="https://www.openstreetmap.org/?mlat=' + encodeURIComponent(item.lat) + '&mlon=' + encodeURIComponent(item.lon) + '#map=15/' + encodeURIComponent(item.lat) + '/' + encodeURIComponent(item.lon) + '" target="_blank" rel="noopener noreferrer">View on OSM ↗</a>');
    }
    if (links.length) html += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' + links.join('') + '</div>';
    box.innerHTML = html;
  }

  function renderDayPills(root, stops) {
    var wrap = root.querySelector('[data-cc="days"]');
    if (!wrap) return;
    var daySet = {};
    stops.forEach(function (s) { daySet[s.day] = true; });
    var days = Object.keys(daySet).map(Number).sort(function (a, b) { return a - b; });
    var html = '<button type="button" class="cc-pill' + (state.activeDay === 'all' ? ' is-active' : '') + '" data-cc-day="all">All days (' + stops.length + ')</button>';
    days.forEach(function (d) {
      var cnt = stops.filter(function (s) { return s.day === d; }).length;
      html += '<button type="button" class="cc-pill' + (String(state.activeDay) === String(d) ? ' is-active' : '') + '" data-cc-day="' + d + '">Day ' + d + ' (' + cnt + ')</button>';
    });
    wrap.innerHTML = html;
  }

  function renderStopList(root, visibleStops) {
    var wrap = root.querySelector('[data-cc="stops"]');
    if (!wrap) return;
    if (!visibleStops.length) {
      wrap.innerHTML = '<h4>Ordered route stops</h4><p class="muted" style="font-size:.78rem">Add stops in the Itinerary tab below to map and connect your day-wise route.</p>';
      return;
    }
    wrap.innerHTML = '<h4>Ordered route stops (' + visibleStops.length + ')</h4>' +
      visibleStops.map(function (s, idx) {
        return '<button type="button" class="cc-stop-item' + (state.selectedId === s.id ? ' is-selected' : '') + '" data-cc-stop="' + esc(s.id) + '">' +
          '<span class="cc-stop-num">' + (idx + 1) + '</span>' +
          '<span><b>' + esc(s.name) + '</b><small>Day ' + s.day + (s.time ? ' · ' + esc(s.time) : '') + (s.approx ? ' · area pin' : '') + '</small></span>' +
        '</button>';
      }).join('');
  }

  function geocodePlace(q, near) {
    var url = apiBase() + '/command-centre/geocode?q=' + encodeURIComponent(q) + (near ? '&near=' + encodeURIComponent(near) : '');
    return fetch(url).then(function (r) {
      if (!r.ok) return null;
      return r.json();
    }).catch(function () { return null; });
  }

  function visibleStopsForDay() {
    if (state.activeDay === 'all') return state.resolvedStops;
    return state.resolvedStops.filter(function (s) { return String(s.day) === String(state.activeDay); });
  }

  function drawMapAndRoute(root) {
    if (!state.map) return;
    state.stopLayer.clearLayers();
    state.routeLayer.clearLayers();

    var visible = visibleStopsForDay();
    renderStopList(root, visible);
    var bounds = [];

    if (state.destCoords) {
      var dm = L.marker([state.destCoords.lat, state.destCoords.lon], { icon: makePin('dest', '★') })
        .addTo(state.stopLayer)
        .bindPopup('<b>' + esc(state.trip.to || 'Destination') + '</b><br>Trip destination');
      dm.on('click', function () {
        state.selectedId = '__dest__';
        renderDetail(root, {
          kind: 'destination',
          name: state.trip.to || state.trip.name,
          notes: state.trip.country ? 'Destination in ' + state.trip.country : 'Primary trip destination',
          lat: state.destCoords.lat,
          lon: state.destCoords.lon
        });
      });
      bounds.push([state.destCoords.lat, state.destCoords.lon]);
    }

    var distinctWaypoints = [];
    visible.forEach(function (s, idx) {
      var color = DAY_COLORS[(s.day - 1) % DAY_COLORS.length];
      var icon = L.divIcon({
        className: '',
        html: '<span class="cc-pin stop" style="background:' + color + '">' + (idx + 1) + '</span>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14]
      });
      var m = L.marker([s.lat, s.lon], { icon: icon })
        .addTo(state.stopLayer)
        .bindPopup('<b>' + (idx + 1) + '. ' + esc(s.name) + '</b><br>Day ' + s.day + (s.time ? ' · ' + esc(s.time) : ''));
      m.on('click', function () {
        state.selectedId = s.id;
        renderStopList(root, visible);
        renderDetail(root, {
          kind: 'stop',
          day: s.day,
          time: s.time,
          name: s.name,
          notes: s.notes,
          lat: s.lat,
          lon: s.lon,
          approx: s.approx
        });
      });
      bounds.push([s.lat, s.lon]);
      var prev = distinctWaypoints[distinctWaypoints.length - 1];
      if (!prev || Math.abs(prev[0] - s.lat) > 0.0005 || Math.abs(prev[1] - s.lon) > 0.0005) {
        distinctWaypoints.push([s.lat, s.lon]);
      }
    });

    if (bounds.length === 1) state.map.setView(bounds[0], 12);
    else if (bounds.length > 1) state.map.fitBounds(bounds, { padding: [38, 38], maxZoom: 14 });

    var distEl = root.querySelector('[data-cc="distance"]');
    var timeEl = root.querySelector('[data-cc="duration"]');
    var countEl = root.querySelector('[data-cc="stopcount"]');
    var srcEl = root.querySelector('[data-cc="source"]');
    if (countEl) countEl.textContent = String(visible.length);

    if (distinctWaypoints.length < 2) {
      if (distEl) distEl.textContent = '—';
      if (timeEl) timeEl.textContent = '—';
      if (srcEl) srcEl.textContent = visible.length ? 'Add 2+ distinct stops' : 'No stops yet';
      return;
    }

    var seq = ++state.routeReqSeq;
    if (srcEl) srcEl.textContent = 'Calculating…';
    fetch(apiBase() + '/command-centre/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ waypoints: distinctWaypoints.slice(0, 25), profile: state.profile })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (seq !== state.routeReqSeq || !data || !Array.isArray(data.geometry)) return;
      var lineColor = state.activeDay === 'all' ? '#264653' : DAY_COLORS[(Number(state.activeDay) - 1) % DAY_COLORS.length];
      L.polyline(data.geometry, {
        color: lineColor,
        weight: 4,
        opacity: 0.85,
        dashArray: data.source === 'estimate' ? '7 7' : null
      }).addTo(state.routeLayer);

      if (distEl) distEl.textContent = Number(data.distanceKm).toFixed(1) + ' km';
      if (timeEl) timeEl.textContent = fmtDuration(data.durationMin);
      if (srcEl) srcEl.textContent = data.source === 'osrm' ? 'OSRM live route' : 'Estimated (straight-line)';
      if (data.notice) setStatus(root, data.notice, false);
    }).catch(function () {
      if (seq !== state.routeReqSeq) return;
      if (srcEl) srcEl.textContent = 'Route unavailable';
    });
  }

  function loadNearby(root) {
    state.nearbyLayer.clearLayers();
    if (state.nearbyMode === 'none' || !state.destCoords) {
      setStatus(root, '');
      return;
    }
    var seq = ++state.nearbyReqSeq;
    setStatus(root, 'Loading nearby ' + (state.nearbyMode === 'all' ? 'attractions & restaurants' : state.nearbyMode) + '…');
    var url = apiBase() + '/command-centre/nearby?lat=' + encodeURIComponent(state.destCoords.lat) +
      '&lon=' + encodeURIComponent(state.destCoords.lon) +
      '&category=' + encodeURIComponent(state.nearbyMode) + '&radius=3500';
    fetch(url).then(function (r) {
      return r.json().then(function (body) {
        if (!r.ok) throw new Error(body.error || 'Could not load nearby places.');
        return body;
      });
    }).then(function (data) {
      if (seq !== state.nearbyReqSeq) return;
      var places = Array.isArray(data.places) ? data.places : [];
      state.nearbyPlaces = places;
      places.forEach(function (p) {
        var isFood = p.category === 'restaurant';
        var marker = L.marker([p.lat, p.lon], {
          icon: makePin(isFood ? 'restaurant' : 'attraction', isFood ? '🍽' : '◈')
        }).addTo(state.nearbyLayer).bindPopup('<b>' + esc(p.name) + '</b><br>' + esc(p.type));
        marker.on('click', function () {
          state.selectedId = 'nb-' + p.id;
          renderDetail(root, {
            kind: p.category,
            type: p.type,
            name: p.name,
            address: p.address,
            cuisine: p.cuisine,
            openingHours: p.openingHours,
            phone: p.phone,
            website: p.website,
            osmUrl: p.osmUrl,
            distanceKm: p.distanceKm,
            lat: p.lat,
            lon: p.lon
          });
        });
      });
      setStatus(root, places.length ? ('Showing ' + places.length + ' nearby places from OpenStreetMap.') : 'No nearby places found within 3.5 km.');
    }).catch(function (err) {
      if (seq !== state.nearbyReqSeq) return;
      setStatus(root, err.message || 'Could not load nearby places.', true);
    });
  }

  function attachTileLayers(root, map, tileConfig) {
    var primary = (tileConfig && tileConfig.primaryTile) || {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, USGS, OpenStreetMap contributors',
      maxZoom: 19
    };
    var fallback = (tileConfig && tileConfig.fallbackTile) || {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; Esri',
      maxZoom: 19
    };
    var primaryErrors = 0;
    var fallbackErrors = 0;
    var switched = false;

    var primaryLayer = L.tileLayer(primary.url, {
      attribution: primary.attribution,
      maxZoom: primary.maxZoom || 19
    }).addTo(map);

    primaryLayer.on('tileerror', function () {
      primaryErrors += 1;
      if (primaryErrors >= 3 && !switched) {
        switched = true;
        map.removeLayer(primaryLayer);
        var fbLayer = L.tileLayer(fallback.url, {
          attribution: fallback.attribution,
          maxZoom: fallback.maxZoom || 19
        }).addTo(map);
        setStatus(root, 'Primary map tiles were blocked; switched to secondary Esri World Street Map tiles.', false);
        fbLayer.on('tileerror', function () {
          fallbackErrors += 1;
          if (fallbackErrors >= 3) {
            setStatus(root, 'Map tiles could not be loaded (network or provider blocked). Markers and route details still work below.', true);
          }
        });
      }
    });
  }

  function resolveTripLocations(root, trip) {
    state.trip = trip;
    var destQuery = [trip.to || trip.destination, trip.country].filter(Boolean).join(', ');
    var stops = collectStops(trip);
    renderDayPills(root, stops);

    setStatus(root, 'Locating ' + (trip.to || 'your destination') + ' and itinerary stops…');
    var configPromise = fetch(apiBase() + '/command-centre/config').then(function (r) {
      return r.ok ? r.json() : null;
    }).catch(function () { return null; });

    return Promise.all([geocodePlace(destQuery || trip.name, ''), configPromise]).then(function (pair) {
      var dest = pair[0];
      var tileConfig = pair[1];
      if (!dest) {
        setStatus(root, 'Could not locate "' + (trip.to || trip.name) + '" on the map.', true);
        return;
      }
      state.destCoords = dest;
      if (!state.map) {
        if (typeof L === 'undefined') {
          setStatus(root, 'Map library could not be loaded. Check your internet connection or ad-blocker.', true);
          return;
        }
        var mapEl = root.querySelector('[data-cc="map"]');
        state.map = L.map(mapEl, { scrollWheelZoom: false }).setView([dest.lat, dest.lon], 12);
        attachTileLayers(root, state.map, tileConfig);
        state.routeLayer = L.layerGroup().addTo(state.map);
        state.nearbyLayer = L.layerGroup().addTo(state.map);
        state.stopLayer = L.layerGroup().addTo(state.map);
        if (typeof ResizeObserver === 'function') {
          new ResizeObserver(function () {
            if (state.map) state.map.invalidateSize();
          }).observe(mapEl);
        } else {
          window.addEventListener('resize', function () {
            if (state.map) state.map.invalidateSize();
          });
        }
      }

      var limitedStops = stops.slice(0, 12);
      return Promise.all(limitedStops.map(function (s, i) {
        return geocodePlace(s.name, trip.to || trip.country || '').then(function (geo) {
          if (geo) {
            return Object.assign({}, s, { lat: geo.lat, lon: geo.lon, approx: geo.source === 'catalog-fallback' });
          }
          // Place gently offset around destination center so user can still see/select every stop
          var angle = (i / Math.max(1, limitedStops.length)) * Math.PI * 2;
          return Object.assign({}, s, {
            lat: dest.lat + Math.sin(angle) * 0.008,
            lon: dest.lon + Math.cos(angle) * 0.008,
            approx: true
          });
        });
      })).then(function (resolved) {
        state.resolvedStops = resolved;
        setStatus(root, resolved.length ? 'Map ready. Select a marker or filter by day.' : 'Destination mapped. Add stops in the Itinerary tab to plot a route.');
        drawMapAndRoute(root);
        if (state.nearbyMode !== 'none') loadNearby(root);
        setTimeout(function () { if (state.map) state.map.invalidateSize(); }, 120);
      });
    });
  }

  function renderShell(root) {
    root.className = 'cc-wrap';
    root.innerHTML =
      '<div class="cc-head">' +
        '<div>' +
          '<span class="label">Interactive Travel Command Centre</span>' +
          '<h2>Route map &amp; nearby guide</h2>' +
          '<p class="muted" style="margin:0;font-size:.82rem">Connected day-wise itinerary stops, travel time estimates, and nearby attractions &amp; restaurants.</p>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn small alt" data-cc-action="refresh">↻ Sync stops</button>' +
        '</div>' +
      '</div>' +
      '<div class="cc-controls">' +
        '<div class="cc-days" data-cc="days" aria-label="Filter route by day"></div>' +
        '<div class="cc-modes" aria-label="Travel mode">' +
          '<button type="button" class="cc-pill is-active" data-cc-profile="driving">Driving</button>' +
          '<button type="button" class="cc-pill" data-cc-profile="walking">Walking</button>' +
          '<button type="button" class="cc-pill" data-cc-profile="cycling">Cycling</button>' +
        '</div>' +
      '</div>' +
      '<div class="cc-controls">' +
        '<div class="cc-nearby-bar" aria-label="Nearby places">' +
          '<span class="label" style="margin-right:4px">Nearby:</span>' +
          '<button type="button" class="cc-pill is-nearby-on" data-cc-nearby="none">Off</button>' +
          '<button type="button" class="cc-pill" data-cc-nearby="attractions">Attractions</button>' +
          '<button type="button" class="cc-pill" data-cc-nearby="restaurants">Restaurants</button>' +
          '<button type="button" class="cc-pill" data-cc-nearby="all">Both</button>' +
        '</div>' +
      '</div>' +
      '<div class="cc-stats">' +
        '<div class="cc-stat"><span class="label">Stops mapped</span><strong data-cc="stopcount">0</strong></div>' +
        '<div class="cc-stat"><span class="label">Route distance</span><strong data-cc="distance">—</strong></div>' +
        '<div class="cc-stat"><span class="label">Est. travel time</span><strong data-cc="duration">—</strong></div>' +
        '<div class="cc-stat"><span class="label">Routing source</span><strong data-cc="source" style="font-size:.86rem">—</strong></div>' +
      '</div>' +
      '<p class="cc-status" data-cc="status" role="status" aria-live="polite"></p>' +
      '<div class="cc-grid">' +
        '<div class="cc-map" data-cc="map" role="region" aria-label="Interactive itinerary map"></div>' +
        '<aside class="cc-side">' +
          '<div class="cc-detail" data-cc="detail"></div>' +
          '<div class="cc-stops-list" data-cc="stops"></div>' +
        '</aside>' +
      '</div>' +
      '<p class="cc-attribution">Map © OpenStreetMap contributors · Geocoding © Nominatim · Routing © OSRM · Nearby places © Overpass API.</p>';

    renderDetail(root, null);

    root.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn || !root.contains(btn)) return;

      if (btn.hasAttribute('data-cc-day')) {
        state.activeDay = btn.getAttribute('data-cc-day');
        [].forEach.call(root.querySelectorAll('[data-cc-day]'), function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        drawMapAndRoute(root);
      } else if (btn.hasAttribute('data-cc-profile')) {
        state.profile = btn.getAttribute('data-cc-profile');
        [].forEach.call(root.querySelectorAll('[data-cc-profile]'), function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        drawMapAndRoute(root);
      } else if (btn.hasAttribute('data-cc-nearby')) {
        state.nearbyMode = btn.getAttribute('data-cc-nearby');
        [].forEach.call(root.querySelectorAll('[data-cc-nearby]'), function (b) {
          b.classList.toggle('is-nearby-on', b === btn);
        });
        loadNearby(root);
      } else if (btn.hasAttribute('data-cc-stop')) {
        var id = btn.getAttribute('data-cc-stop');
        var found = state.resolvedStops.find(function (s) { return s.id === id; });
        if (!found || !state.map) return;
        state.selectedId = id;
        renderStopList(root, visibleStopsForDay());
        state.map.flyTo([found.lat, found.lon], 14, { duration: 0.6 });
        renderDetail(root, {
          kind: 'stop',
          day: found.day,
          time: found.time,
          name: found.name,
          notes: found.notes,
          lat: found.lat,
          lon: found.lon,
          approx: found.approx
        });
      } else if (btn.getAttribute('data-cc-action') === 'refresh') {
        var latest = getStoredTrip();
        if (latest) resolveTripLocations(root, latest);
      }
    });
  }

  function boot() {
    var root = document.getElementById('command-centre-root');
    if (!root) return;
    var trip = getStoredTrip();
    if (!trip) { root.hidden = true; return; }
    root.hidden = false;
    if (!root.getAttribute('data-cc-mounted')) {
      root.setAttribute('data-cc-mounted', '1');
      renderShell(root);
    }
    if (state.bootedForTrip === trip.id) return;
    state.bootedForTrip = trip.id;
    resolveTripLocations(root, trip);
  }

  document.addEventListener('tripsyc:state-ready', boot);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
