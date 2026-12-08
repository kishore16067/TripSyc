/* ==========================================================
   Tripsyc — browser UI with a local display cache and API sync.
   Include on: login, dashboard, create-trip, trip, profile.
   ========================================================== */
(function () {
  'use strict';

  var KEY = 'tripsync_data_v1';
  var TOKEN_KEY = 'tripsync_token_v1';
  var API_BASE = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  var ME = '__me__'; // internal id for the logged-in person
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- storage ---------- */
  function read() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.trips)) return d;
    } catch (e) {}
    return { trips: [], current: null, user: null };
  }
  var data = read();
  var syncTimer = null;
  var syncPromise = null;
  var syncVersion = 0;
  var savedVersion = 0;
  var isAuthenticated = false;

  function showBackendStatus(message) {
    var status = $('backend-status');
    if (!status) {
      status = document.createElement('div');
      status.id = 'backend-status';
      status.setAttribute('role', 'alert');
      status.style.cssText = 'position:fixed;z-index:9999;top:12px;left:50%;transform:translateX(-50%);max-width:calc(100% - 24px);padding:12px 18px;border-radius:8px;background:#8b2f24;color:#fff;font:600 14px/1.4 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.2)';
      document.body.appendChild(status);
    }
    status.textContent = message;
    status.hidden = !message;
  }

  function apiRequest(path, options) {
    options = options || {};
    var headers = Object.assign({}, options.headers || {});
    if (options.body) headers['Content-Type'] = 'application/json';
    return fetch(API_BASE + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body,
      credentials: 'include'
    }).catch(function () {
      var networkError = new Error('Cannot reach the Tripsyc server. Start the backend (cd backend, npm start) and open http://localhost:5000.');
      networkError.status = 0;
      throw networkError;
    }).then(function (response) {
      return response.json().catch(function () { return null; }).then(function (body) {
        if (body === null && !response.ok) {
          var wrong = new Error('This page is not connected to the Tripsyc backend. Open http://localhost:5000 after running npm start in the backend folder.');
          wrong.status = response.status;
          throw wrong;
        }
        body = body || {};
        if (!response.ok) {
          var error = new Error(body.error || 'The server request failed.');
          error.status = response.status;
          error.details = body.details;
          throw error;
        }
        return body;
      });
    });
  }

  function cacheData() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
  }

  function flushRemoteState() {
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    if (!isAuthenticated) return Promise.resolve();
    if (syncPromise) return syncPromise;

    var version = syncVersion;
    var body = JSON.stringify({ trips: data.trips, current: data.current });
    var request = apiRequest('/state', { method: 'PUT', body: body }).then(function () {
      savedVersion = version;
      showBackendStatus('');
    });
    syncPromise = request.then(function () {
      syncPromise = null;
      if (syncVersion !== savedVersion) return flushRemoteState();
    }, function (error) {
      syncPromise = null;
      showBackendStatus(error.message || 'Could not save your trips to the backend.');
      throw error;
    });
    return syncPromise;
  }

  function establishSession(result) {
    localStorage.removeItem(TOKEN_KEY);
    isAuthenticated = true;
    data = result.state;
    data.user = result.user;
    syncVersion++;
    savedVersion = syncVersion;
    cacheData();
    showBackendStatus('');
  }

  function save() {
    cacheData();
    if (!isAuthenticated) return;
    syncVersion++;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      flushRemoteState().catch(function () {});
    }, 250);
  }

  /* ---------- helpers ---------- */
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }
  function money(n) {
    return '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  function meName() { return (data.user && data.user.name) || 'You'; }
  function disp(n) { return n === ME ? meName() : n; }
  function verb(n) { return disp(n) === 'You' ? 'owe' : 'owes'; }
  function initials(name) {
    var p = String(name).trim().split(/\s+/);
    return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
  }
  function pd(s) { return s ? new Date(s + 'T00:00:00') : null; }
  function fd(s, opts) {
    var d = pd(s);
    return d ? d.toLocaleDateString('en-IN', opts || { day: 'numeric', month: 'short' }) : '';
  }
  function findTrip(id) {
    for (var i = 0; i < data.trips.length; i++) if (data.trips[i].id === id) return data.trips[i];
    return null;
  }
  function fail(input, msg) {
    input.setCustomValidity(msg);
    input.reportValidity();
    input.addEventListener('input', function clr() {
      input.setCustomValidity('');
      input.removeEventListener('input', clr);
    });
  }
  function makeCode(to) {
    var l = String(to || '').replace(/[^a-z]/gi, '').toUpperCase().slice(0, 3);
    while (l.length < 3) l += 'X';
    var c;
    do { c = l + '-' + (1000 + Math.floor(Math.random() * 9000)); }
    while (data.trips.some(function (t) { return t.code === c; }));
    return c;
  }
  function nameFromEmail(email) {
    return String(email).split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  /* ---------- money maths ---------- */
  function knownNames(trip) {
    var set = {};
    (trip.crew || []).forEach(function (c) { set[c.name] = 1; });
    (trip.expenses || []).forEach(function (e) {
      set[e.paidBy] = 1;
      Object.keys(e.shares).forEach(function (n) { set[n] = 1; });
    });
    delete set[ME];
    return Object.keys(set);
  }
  function canon(trip, raw) {
    var n = String(raw).trim().replace(/\s+/g, ' ');
    var l = n.toLowerCase();
    if (['me', 'you', 'i', 'myself', 'self'].indexOf(l) > -1 || l === meName().toLowerCase()) return ME;
    var known = knownNames(trip);
    for (var i = 0; i < known.length; i++) if (known[i].toLowerCase() === l) return known[i];
    return n;
  }
  function balances(trip) {
    var bal = {};
    (trip.expenses || []).forEach(function (e) {
      bal[e.paidBy] = (bal[e.paidBy] || 0) + e.amount;
      Object.keys(e.shares).forEach(function (n) { bal[n] = (bal[n] || 0) - e.shares[n]; });
    });
    return bal;
  }
  function settlements(trip) {
    var bal = balances(trip), cr = [], db = [];
    Object.keys(bal).forEach(function (n) {
      var v = Math.round(bal[n] * 100) / 100;
      if (v > 0.01) cr.push({ n: n, v: v }); else if (v < -0.01) db.push({ n: n, v: -v });
    });
    var desc = function (a, b) { return b.v - a.v; };
    cr.sort(desc); db.sort(desc);
    var out = [], i = 0, j = 0;
    while (i < db.length && j < cr.length) {
      var x = Math.min(db[i].v, cr[j].v);
      out.push({ from: db[i].n, to: cr[j].n, amt: Math.round(x * 100) / 100 });
      db[i].v -= x; cr[j].v -= x;
      if (db[i].v < 0.01) i++;
      if (cr[j].v < 0.01) j++;
    }
    return out;
  }
  function totalSpent(trip) {
    return (trip.expenses || []).reduce(function (s, e) { return s + e.amount; }, 0);
  }

  /* ---------- expense categories (Phase 4) ---------- */
  var EXP_CATS = [
    { id: 'transport', label: 'Transport', color: '#9cc7d6' },
    { id: 'accommodation', label: 'Accommodation', color: '#2e6b5e' },
    { id: 'food', label: 'Food', color: '#e9b43a' },
    { id: 'activities', label: 'Activities', color: '#d8432a' },
    { id: 'miscellaneous', label: 'Miscellaneous', color: '#4d5b6a' }
  ];
  function catMeta(id) {
    for (var i = 0; i < EXP_CATS.length; i++) if (EXP_CATS[i].id === id) return EXP_CATS[i];
    return EXP_CATS[EXP_CATS.length - 1];
  }
  function ensureCat(e) {
    if (!e.category || !catMeta(e.category)) e.category = 'miscellaneous';
    return e.category;
  }
  function spentByCategory(trip) {
    var map = {};
    EXP_CATS.forEach(function (c) { map[c.id] = 0; });
    (trip.expenses || []).forEach(function (e) {
      var c = ensureCat(e);
      map[c] = (map[c] || 0) + e.amount;
    });
    return map;
  }
  function paidByPerson(trip) {
    var map = {};
    (trip.expenses || []).forEach(function (e) {
      map[e.paidBy] = (map[e.paidBy] || 0) + e.amount;
    });
    return map;
  }
  function tripBudgetCap(trip) {
    var b = Number(trip.budget) || 0;
    var size = Number(trip.size) || 1;
    return b > 0 ? b * size : 0;
  }
  function mockAiTips(trip) {
    var total = totalSpent(trip);
    var byCat = spentByCategory(trip);
    var cap = tripBudgetCap(trip);
    var tips = [];
    var food = byCat.food || 0;
    var transport = byCat.transport || 0;
    var activities = byCat.activities || 0;
    var accommodation = byCat.accommodation || 0;

    if (!trip.expenses || !trip.expenses.length) {
      return ['Start logging expenses — even small ones — so the budget picture stays accurate.'];
    }
    if (cap > 0 && total > cap * 0.85) {
      tips.push('You’re past 85% of the trip budget. Pause on non-essentials or rebalance remaining days.');
    } else if (cap > 0 && total > cap * 0.6) {
      tips.push('About ' + Math.round(total / cap * 100) + '% of the budget is used. Keep an eye on daily averages.');
    }
    if (total > 0 && food / total > 0.4) {
      tips.push('Food is a large slice of spending. Try local markets or shared group meals to cut costs.');
    }
    if (total > 0 && transport / total > 0.3) {
      tips.push('Transport is running high. Consider shared cabs, day passes, or walking for short hops.');
    }
    if (total > 0 && activities / total > 0.35) {
      tips.push('Activities are eating into the budget. Look for free walking tours or city passes that bundle tickets.');
    }
    if (accommodation > 0 && total > 0 && accommodation / total > 0.45) {
      tips.push('Accommodation is the biggest cost. If nights remain, check flexible cancellation for cheaper options.');
    }
    if (trip.expenses.length >= 3) {
      var avg = total / trip.expenses.length;
      tips.push('Average expense is ' + money(avg) + '. Splitting bigger purchases equally keeps settlements simple.');
    }
    var st = settlements(trip);
    if (st.length >= 3) {
      tips.push('Several open balances — settle up sooner so nobody is left chasing payments after the trip.');
    }
    if (cap > 0 && total < cap * 0.4 && trip.expenses.length >= 2) {
      tips.push('You’re under 40% of budget so far. Nice buffer — save a bit for a spontaneous treat or emergency.');
    }
    if (!tips.length) {
      tips.push('Spending looks balanced. Keep logging and re-check the category chart as the trip goes on.');
    }
    return tips.slice(0, 4);
  }

  /* ==========================================================
     LOGIN / SIGN UP — remember who you are (no password in URL)
     ========================================================== */
  function initAuth() {
    var lf = $('login'), jf = $('join');
    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    function setFeedback(el, kind, message) {
      if (!el) return;
      if (!message) {
        el.hidden = true;
        el.className = 'auth-feedback';
        el.textContent = '';
        return;
      }
      el.hidden = false;
      el.className = 'auth-feedback ' + kind;
      if (kind === 'loading') {
        el.innerHTML = '<span class="auth-spinner" aria-hidden="true"></span><span>' + esc(message) + '</span>';
      } else {
        el.textContent = message;
      }
    }

    function setFieldState(fieldEl, inputEl, stateName, errEl, errText) {
      if (!fieldEl || !inputEl) return;
      fieldEl.classList.remove('is-valid', 'is-invalid');
      inputEl.setCustomValidity('');
      if (stateName === 'valid') {
        fieldEl.classList.add('is-valid');
      } else if (stateName === 'invalid') {
        fieldEl.classList.add('is-invalid');
        if (errEl && errText) errEl.textContent = errText;
        inputEl.setCustomValidity(errText || 'Invalid value');
      }
    }

    if (new URLSearchParams(location.search).get('logout') === 'unconfirmed') {
      showBackendStatus('The server could not confirm logout. Please try again when it is available.');
    }

    if (lf) {
      var lEmail = lf.elements['email'];
      var lPass = lf.elements['password'];
      var lEmailField = $('l-email-field');
      var lPassField = $('l-pass-field');
      var lEmailErr = $('l-email-err');
      var lPassErr = $('l-pass-err');
      var lFeedback = $('login-feedback');
      var lSubmit = $('login-submit');
      var loginInProgress = false;

      function clearLoginValidation() {
        setFeedback(lFeedback, '', '');
        setFieldState(lEmailField, lEmail, 'clear');
        setFieldState(lPassField, lPass, 'clear');
      }

      lEmail.addEventListener('input', function () {
        setFeedback(lFeedback, '', '');
        setFieldState(lEmailField, lEmail, 'clear');
        setFieldState(lPassField, lPass, 'clear');
      });
      lEmail.addEventListener('blur', function () {
        var val = lEmail.value.trim();
        if (!val) return;
        if (!EMAIL_RE.test(val)) {
          setFieldState(lEmailField, lEmail, 'invalid', lEmailErr, 'Please enter a valid email address.');
        } else {
          // A well-formed email is not proof that the account credentials are valid.
          setFieldState(lEmailField, lEmail, 'clear');
        }
      });
      lPass.addEventListener('input', function () {
        setFeedback(lFeedback, '', '');
        // Never display a green tick on a login password field before server verification
        setFieldState(lPassField, lPass, 'clear');
      });

      lf.addEventListener('submit', function (e) {
        e.preventDefault();
        if (loginInProgress) return;
        var rawEmail = lEmail.value.trim();
        var email = rawEmail.toLowerCase();
        var password = lPass.value;

        setFeedback(lFeedback, '', '');

        if (!rawEmail || !EMAIL_RE.test(rawEmail)) {
          setFieldState(lEmailField, lEmail, 'invalid', lEmailErr, 'Please enter a valid email address.');
          setFieldState(lPassField, lPass, 'clear');
          lEmail.focus();
          return;
        }
        if (!password) {
          setFieldState(lEmailField, lEmail, 'clear');
          setFieldState(lPassField, lPass, 'invalid', lPassErr, 'Password is required.');
          lPass.focus();
          return;
        }

        // Clear any green ticks while verifying credentials with backend
        setFieldState(lEmailField, lEmail, 'clear');
        setFieldState(lPassField, lPass, 'clear');
        loginInProgress = true;
        lEmail.disabled = true;
        lPass.disabled = true;
        if (lSubmit) {
          lSubmit.disabled = true;
          lSubmit.textContent = 'Logging in…';
        }
        setFeedback(lFeedback, 'loading', 'Verifying credentials…');

        apiRequest('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email, password: password })
        }).then(function (result) {
          establishSession(result);
          setFieldState(lEmailField, lEmail, 'valid');
          setFieldState(lPassField, lPass, 'valid');
          setFeedback(lFeedback, 'success', '✓ Login successful! Redirecting to your dashboard…');
          if (lSubmit) lSubmit.textContent = 'Success ✓';
          setTimeout(function () {
            location.href = 'dashboard.html';
          }, 250);
        }).catch(function (error) {
          isAuthenticated = false;
          loginInProgress = false;
          lEmail.disabled = false;
          lPass.disabled = false;
          if (lSubmit) {
            lSubmit.disabled = false;
            lSubmit.textContent = 'Log in';
          }
          setFieldState(lEmailField, lEmail, 'clear');
          setFieldState(lPassField, lPass, 'clear');
          var msg = error.message || 'Could not log in.';
          if (error.status === 401) {
            msg = 'Incorrect email or password. Please try again.';
            lPassField.classList.add('is-invalid');
            if (lPassErr) lPassErr.textContent = '';
          } else if (error.status === 400 && Array.isArray(error.details) && error.details.length) {
            msg = error.details[0].message || msg;
          }
          setFeedback(lFeedback, 'error', msg);
        });
      });

      clearLoginValidation();
    }

    if (jf) {
      var jFeedback = $('join-feedback');
      var jSubmit = $('join-submit');
      jf.addEventListener('submit', function (e) {
        e.preventDefault();
        setFeedback(jFeedback, '', '');
        if (!jf.checkValidity()) { jf.reportValidity(); return; }

        var guestState = !data.user && Array.isArray(data.trips)
          ? { trips: data.trips, current: data.current }
          : { trips: [], current: null };

        if (jSubmit) {
          jSubmit.disabled = true;
          jSubmit.textContent = 'Creating account…';
        }
        setFeedback(jFeedback, 'loading', 'Creating your account…');

        apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: jf.elements['name'].value.trim(),
            email: jf.elements['email'].value.trim().toLowerCase(),
            password: jf.elements['password'].value,
            city: jf.elements['city'].value.trim(),
            state: guestState
          })
        }).then(function (result) {
          establishSession(result);
          setFeedback(jFeedback, 'success', '✓ Account created! Redirecting to your dashboard…');
          if (jSubmit) jSubmit.textContent = 'Success ✓';
          setTimeout(function () {
            location.href = 'dashboard.html';
          }, 250);
        }).catch(function (error) {
          if (jSubmit) {
            jSubmit.disabled = false;
            jSubmit.textContent = 'Create account';
          }
          var msg = error.message || 'Could not create your account.';
          if (error.status === 400 && Array.isArray(error.details) && error.details.length) {
            msg = error.details[0].message || msg;
          }
          setFeedback(jFeedback, 'error', msg);
        });
      });
    }
  }

  /* ==========================================================
     CREATE TRIP
     ========================================================== */
  function initCreate() {
    var f = $('trip-form');
    var el = f.elements;
    var editParams = new URLSearchParams(location.search);
    var editingTrip = findTrip(editParams.get('edit'));

    if (editingTrip) {
      ['name', 'from', 'to', 'start', 'end', 'size', 'tier', 'budget', 'perm', 'notes'].forEach(function (key) {
        if (el[key]) el[key].value = editingTrip[key] == null ? '' : editingTrip[key];
      });
      (editingTrip.moods || []).forEach(function (mood) {
        var moodInput = f.querySelector('input[name="mood"][value="' + String(mood).replace(/"/g, '') + '"]');
        if (moodInput) moodInput.checked = true;
      });
      (editingTrip.crew || []).slice(0, 4).forEach(function (member, index) {
        var inviteInput = el['invite' + (index + 1)];
        if (inviteInput) inviteInput.value = member.email || '';
      });
      var pageTitle = $('create-trip-title');
      var submitButton = f.querySelector('button[type="submit"]');
      if (pageTitle) pageTitle.textContent = 'Edit your trip';
      if (submitButton) submitButton.textContent = 'Save changes';
    }

    // pre-fill from the boarding pass on the home page (?from=&to=&start=&size=&budget=)
    try {
      var q = new URLSearchParams(location.search);
      ['from', 'to', 'start', 'size', 'budget', 'name', 'tier'].forEach(function (k) {
        if (q.get(k) && el[k]) el[k].value = q.get(k);
      });
      if (q.get('moods')) {
        q.get('moods').split(',').forEach(function (mood) {
          var checkbox = f.querySelector('input[name="mood"][value="' + mood.replace(/"/g, '') + '"]');
          if (checkbox) checkbox.checked = true;
        });
      }
    } catch (e) {}

    // only upcoming dates: start can't be before today, end can't be before start
    function todayStr() {
      var d = new Date();
      return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
    var today = todayStr();
    el['start'].min = editingTrip ? '' : today;
    if (!editingTrip && el['start'].value && el['start'].value < today) el['start'].value = ''; // drop past date from the home-page boarding pass
    function syncDates() {
      el['end'].min = editingTrip ? (el['start'].value || '') : (el['start'].value && el['start'].value > today ? el['start'].value : today);
      if (el['end'].value && el['end'].value < el['end'].min) el['end'].value = el['end'].min;
    }
    el['start'].addEventListener('input', syncDates);
    el['start'].addEventListener('change', syncDates);
    syncDates();

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!f.checkValidity()) { f.reportValidity(); return; }

      var moods = [].slice.call(f.querySelectorAll('input[name=mood]:checked')).map(function (i) { return i.value; });
      var crew = [];
      ['invite1', 'invite2', 'invite3', 'invite4'].forEach(function (k) {
        var mail = el[k].value.trim().toLowerCase();
        if (mail && !crew.some(function (c) { return c.email === mail; })) {
          crew.push({ id: uid(), name: nameFromEmail(mail), email: mail, role: 'member', status: 'invited' });
        }
      });

      var trip = editingTrip || {
        id: uid(), code: makeCode(el['to'].value), created: Date.now(),
        stops: [], ideas: [], polls: [], expenses: [], packing: [], checks: {},
        tasks: [], announcements: [], crew: []
      };
      Object.assign(trip, {
        name: el['name'].value.trim(),
        from: el['from'].value.trim(),
        to: el['to'].value.trim(),
        start: el['start'].value,
        end: el['end'].value,
        size: parseInt(el['size'].value, 10) || 1,
        tier: el['tier'].value,
        budget: parseFloat(el['budget'].value) || 0,
        moods: moods,
        perm: el['perm'].value,
        notes: el['notes'].value.trim()
      });
      crew.forEach(function (member) {
        if (!trip.crew.some(function (current) { return current.email.toLowerCase() === member.email; })) trip.crew.push(member);
      });
      if (!editingTrip) data.trips.push(trip);
      data.current = trip.id;
      save();
      flushRemoteState().then(function () {
        location.href = 'trip.html?id=' + encodeURIComponent(trip.id);
      }).catch(function () {});
    });
  }

  /* ==========================================================
     DASHBOARD
     ========================================================== */
  function initDashboard() {
    var list = $('trip-list'), empty = $('trips-empty'), ghost = $('ghost-wrap');
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var tripFilter = 'all';

    function status(t) {
      var s = pd(t.start), e = pd(t.end) || s;
      if (e < today) return { k: 'done', tag: '<span class="tag idea">Done</span>' };
      if (s <= today) return { k: 'now', tag: '<span class="tag go">On now</span>' };
      var days = Math.round((s - today) / 864e5);
      return { k: 'up', tag: '<span class="tag wait">' + (days === 1 ? 'Tomorrow' : 'In ' + days + ' days') + '</span>' };
    }

    function renderPulse() {
      var card = $('plan-pulse');
      if (!card) return;
      if (!data.trips.length) { card.hidden = true; return; }

      var candidates = data.trips.filter(function (t) {
        var lastDay = pd(t.end) || pd(t.start);
        return !lastDay || lastDay >= today;
      }).sort(function (a, b) {
        return (a.start || '9999-99-99').localeCompare(b.start || '9999-99-99');
      });
      var trip = candidates[0] || data.trips.slice().sort(function (a, b) {
        return (b.end || b.start || '').localeCompare(a.end || a.start || '');
      })[0];
      var tripUrl = 'trip.html?id=' + encodeURIComponent(trip.id);
      var crew = Array.isArray(trip.crew) ? trip.crew : [];
      var stops = Array.isArray(trip.stops) ? trip.stops : [];
      var packing = Array.isArray(trip.packing) ? trip.packing : [];
      var expectedPeople = Math.max(1, Number(trip.size) || 1);
      var detailsReady = Boolean(trip.to && trip.start && trip.end);
      var budgetReady = Number(trip.budget) > 0;
      var groupReady = expectedPeople <= 1 || crew.length >= expectedPeople - 1;
      var steps = [
        { label: 'Destination and dates', done: detailsReady, detail: detailsReady ? trip.to + ' · ' + fd(trip.start) + ' – ' + fd(trip.end) : 'Add a destination and travel dates', tab: 'itinerary' },
        { label: 'First itinerary stop', done: stops.length > 0, detail: stops.length ? stops.length + ' planned stop' + (stops.length === 1 ? '' : 's') : 'Add one activity or place', tab: 'itinerary' },
        { label: 'Trip budget', done: budgetReady, detail: budgetReady ? money(trip.budget) + ' per person' : 'Set a budget to track costs', tab: 'money' },
        { label: 'Travelers', done: groupReady, detail: expectedPeople <= 1 ? 'Solo trip' : groupReady ? crew.length + ' traveler' + (crew.length === 1 ? '' : 's') + ' invited' : 'Invite your travelers', tab: 'group' },
        { label: 'Packing list', done: packing.length > 0, detail: packing.length ? packing.length + ' item' + (packing.length === 1 ? '' : 's') + ' added' : 'Start a shared packing list', tab: 'packing' }
      ];
      var complete = steps.filter(function (step) { return step.done; }).length;
      var next = steps.filter(function (step) { return !step.done; })[0];
      var summary = trip.to ? trip.name + ' · ' + trip.to : trip.name;
      $('pulse-summary').textContent = summary;
      $('pulse-count').textContent = complete + ' of ' + steps.length + ' helpful basics in place';
      $('pulse-open-trip').href = tripUrl;
      var track = card.querySelector('.pulse-track');
      var percentage = Math.round(complete / steps.length * 100);
      track.setAttribute('aria-valuenow', String(percentage));
      track.setAttribute('aria-valuetext', complete + ' of ' + steps.length + ' planning basics in place');
      $('pulse-bar').style.width = percentage + '%';
      $('pulse-steps').innerHTML = steps.map(function (step) {
        var href = tripUrl + '&tab=' + step.tab;
        return '<a class="pulse-step' + (step.done ? ' is-done' : '') + '" href="' + href + '">' +
          '<span class="pulse-mark" aria-hidden="true">' + (step.done ? '✓' : '＋') + '</span>' +
          '<span class="pulse-copy"><b>' + esc(step.label) + '</b><small>' + esc(step.detail) + '</small></span>' +
          '<span class="pulse-action">' + (step.done ? 'Review' : 'Add') + ' <span aria-hidden="true">→</span></span></a>';
      }).join('');
      $('pulse-find-stay').href = 'stays.html?tripId=' + encodeURIComponent(trip.id);
      $('pulse-memories').href = 'memories.html?tripId=' + encodeURIComponent(trip.id) + '&createAlbum=1';
      card.hidden = false;
    }

    function render() {
      var up = 0, done = 0, votes = 0, owe = 0;
      data.trips.forEach(function (t) {
        var st = status(t);
        if (st.k === 'done') done++; else up++;
        (t.polls || []).forEach(function (p) {
          if (!p.options.some(function (o) { return o.voters.indexOf(ME) > -1; })) votes++;
        });
        (t.ideas || []).forEach(function (i) { if (i.voters.indexOf(ME) < 0) votes++; });
        settlements(t).forEach(function (s) { if (s.from === ME) owe += s.amt; });
      });
      $('c-up').textContent = up;
      $('c-votes').textContent = votes;
      $('c-owe').textContent = money(owe);
      $('c-done').textContent = done;
      renderPulse();

      if (!data.trips.length) {
        empty.style.display = ''; ghost.style.display = ''; list.style.display = 'none'; list.innerHTML = '';
        return;
      }
      empty.style.display = 'none'; ghost.style.display = 'none'; list.style.display = '';

      var sorted = data.trips.slice().sort(function (a, b) { return (a.start || '').localeCompare(b.start || ''); });
      var visibleTrips = sorted.filter(function (trip) {
        if (tripFilter === 'all') return true;
        return tripFilter === 'past' ? status(trip).k === 'done' : status(trip).k !== 'done';
      });
      if (!visibleTrips.length) {
        list.innerHTML = '<div class="empty"><p class="big">' + (tripFilter === 'past' ? 'No previous trips yet.' : 'No upcoming trips yet.') + '</p><p class="muted">Your trips will show here when they match this filter.</p></div>';
        return;
      }
      list.innerHTML = visibleTrips.map(function (t) {
        var st = status(t), sd = pd(t.start);
        var people = [{ n: meName() }].concat((t.crew || []).map(function (c) { return { n: c.name }; })).slice(0, 4);
        return '<article class="ticket">' +
          '<div class="date"><b>' + (sd ? sd.getDate() : '--') + '</b><span class="label" style="color:inherit">' +
            (sd ? sd.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '') + '</span></div>' +
          '<div class="body">' + st.tag + '<span class="tag idea">' + esc(t.tier) + '</span>' +
            '<h3 style="margin:10px 0 4px">' + esc(t.name) + '</h3>' +
            '<p class="muted">' + (t.from ? esc(t.from) + ' → ' : '') + esc(t.to) + ' · ' + fd(t.start) + ' – ' + fd(t.end) +
              ' · ' + t.size + (t.size === 1 ? ' person' : ' people') + '</p>' +
            '<p class="muted" style="font-size:.8rem">Invite code: <b>' + esc(t.code) + '</b>' +
              (t.budget ? ' · Budget ' + money(t.budget) + ' each' : '') + '</p>' +
            '<div class="avatars">' + people.map(function (p) { return '<span>' + esc(initials(p.n)) + '</span>'; }).join('') + '</div>' +
          '</div>' +
          '<div class="act"><a class="btn small" href="trip.html?id=' + encodeURIComponent(t.id) + '">Open</a>' +
            '<a class="btn small alt" href="memories.html?tripId=' + encodeURIComponent(t.id) + '">Memories</a>' +
            (t.owned === false ? '' : '<a class="btn small alt" href="create-trip.html?edit=' + encodeURIComponent(t.id) + '">Edit</a>') +
            (t.owned === false ? '' : '<button type="button" class="btn small alt" data-del="' + esc(t.id) + '">Delete</button>') + '</div>' +
        '</article>';
      }).join('');
    }

    list.addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]');
      if (!b) return;
      var t = findTrip(b.getAttribute('data-del'));
      if (!t || !confirm('Delete "' + t.name + '" and everything in it?')) return;
      apiRequest('/trips/' + encodeURIComponent(t.id), { method: 'DELETE' }).then(function () {
        data.trips = data.trips.filter(function (x) { return x !== t; });
        if (data.current === t.id) data.current = null;
        save(); render();
      }).catch(function (error) { showBackendStatus(error.message); });
    });

    var filters = document.querySelector('.trip-filters');
    if (filters) filters.addEventListener('click', function (event) {
      var button = event.target.closest('[data-trip-filter]');
      if (!button) return;
      tripFilter = button.getAttribute('data-trip-filter');
      filters.querySelectorAll('[data-trip-filter]').forEach(function (item) {
        var active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      render();
    });

    // Join by invitation code, then refresh the account's database-backed state.
    var jf = document.querySelector('form.addbox');
    var inviteCode = new URLSearchParams(location.search).get('invite');
    if (jf && inviteCode && jf.elements['code']) jf.elements['code'].value = inviteCode.toUpperCase();
    if (jf) jf.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = jf.elements['code'];
      if (!jf.checkValidity()) { jf.reportValidity(); return; }
      var c = input.value.trim().toUpperCase();
      apiRequest('/trips/join', { method: 'POST', body: JSON.stringify({ code: c }) }).then(function (result) {
        return apiRequest('/state').then(function (state) {
          data = state;
          cacheData();
          location.href = 'trip.html?id=' + encodeURIComponent(result.tripId);
        });
      }).catch(function (error) {
        fail(input, error.message || 'That invite code could not be used.');
      });
    });

    var savedList = $('saved-destination-list');
    function renderSaved(destinations) {
      if (!savedList) return;
      var savedEmpty = $('saved-destination-empty');
      if (!destinations.length) {
        savedList.innerHTML = '';
        if (savedEmpty) savedEmpty.style.display = '';
        return;
      }
      if (savedEmpty) savedEmpty.style.display = 'none';
      savedList.innerHTML = destinations.map(function (destination) {
        return '<article class="ticket saved-destination"><div class="body"><h3>' + esc(destination.name) + '</h3>' +
          '<p class="muted">' + esc([destination.region, destination.country].filter(Boolean).join(' · ')) + '</p></div>' +
          '<div class="act"><a class="btn small" href="explore.html#search/' + encodeURIComponent(destination.name) + '">Explore</a>' +
          '<button type="button" class="btn small alt" data-unsave="' + esc(destination.id) + '">Remove</button></div></article>';
      }).join('');
    }
    if (savedList) {
      savedList.addEventListener('click', function (event) {
        var button = event.target.closest('[data-unsave]');
        if (!button) return;
        var id = button.getAttribute('data-unsave');
        apiRequest('/destinations/' + encodeURIComponent(id) + '/save', { method: 'DELETE' })
          .then(function () { return apiRequest('/destinations/saved'); })
          .then(function (result) { renderSaved(result.destinations); })
          .catch(function (error) { showBackendStatus(error.message); });
      });
      apiRequest('/destinations/saved')
        .then(function (result) { renderSaved(result.destinations); })
        .catch(function (error) { showBackendStatus(error.message); });
    }

    render();
  }

  /* ==========================================================
     TRIP PLANNER (all five tabs)
     ========================================================== */
  function initTrip() {
    var params = new URLSearchParams(location.search);
    var trip = findTrip(params.get('id')) || findTrip(data.current) || data.trips[data.trips.length - 1] || null;

    if (!trip) {
      $('no-trip').style.display = '';
      $('trip-hero').style.display = 'none';
      document.querySelector('.tabset').style.display = 'none';
      return;
    }
    var tabTargets = { itinerary: 'tb1', ideas: 'tb2', money: 'tb3', packing: 'tb4', group: 'tb5' };
    var requestedTab = tabTargets[params.get('tab') || ''];
    if (requestedTab) {
      var tabInput = $(requestedTab);
      if (tabInput) tabInput.checked = true;
    }
    data.current = trip.id; save();
    ['stops', 'ideas', 'polls', 'expenses', 'packing', 'crew', 'tasks', 'announcements', 'travelDetails', 'savedStays'].forEach(function (k) { trip[k] = trip[k] || []; });
    trip.checks = trip.checks || {};

    var savedPlanSection = $('saved-smart-plan');
    var savedPlanContent = $('saved-plan-content');
    var savedPlan = trip.plannerPlan && trip.plannerPlan.selectedOption;
    if (savedPlanSection && savedPlanContent && savedPlan) {
      function planList(items) {
        return '<ul class="planner-list">' + (items || []).map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ul>';
      }
      var planInputs = trip.plannerPlan.inputs || {};
      var planExpenses = savedPlan.estimatedExpenses || {};
      savedPlanContent.innerHTML = '<p class="muted">' + esc(savedPlan.title) + ' · ' + esc(savedPlan.summary) + '</p>' +
        '<div class="planner-stat-grid saved-plan-stats">' +
          '<div class="planner-stat"><small>Estimated per person</small><b>' + money(savedPlan.estimatedTotal) + '</b></div>' +
          '<div class="planner-stat"><small>Estimated group total</small><b>' + money(Number(savedPlan.estimatedTotal) * (Number(planInputs.travellers) || Number(trip.size) || 1)) + '</b></div>' +
          '<div class="planner-stat"><small>CO₂e per traveller (rough)</small><b>~' + esc(savedPlan.estimatedCo2KgPerTraveller) + ' kg</b></div>' +
          '<div class="planner-stat"><small>Trip style</small><b>' + esc(savedPlan.title) + '</b></div>' +
        '</div>' +
        '<div class="saved-plan-columns"><div><h3>Stay ideas</h3>' + planList((savedPlan.recommendedHotels || []).map(function (hotel) { return hotel.name + ' — ' + hotel.type + ' near ' + hotel.area + ' (' + money(hotel.estimatedNightlyCost) + '/night estimate)'; })) +
          '<h3>Getting around</h3>' + planList(savedPlan.transportSuggestions) + '<h3>Good times to visit</h3><p>' + esc(savedPlan.bestTimesToVisit || '') + '</p></div>' +
          '<div><h3>Estimated expenses</h3>' + planList(Object.keys(planExpenses).map(function (key) { return key.replace(/([A-Z])/g, ' $1') + ': ' + money(planExpenses[key]); })) +
          '<h3>Planning notes</h3>' + planList(savedPlan.notes) + '</div></div>' +
        '<h3>Day-by-day outline</h3><div class="saved-plan-days">' + (savedPlan.itinerary || []).map(function (day) {
          return '<article class="planner-day"><h4>Day ' + Number(day.day) + ' · ' + esc(day.theme) + '</h4>' +
            '<p><b>Morning:</b> ' + esc(day.morning) + '</p><p><b>Afternoon:</b> ' + esc(day.afternoon) + '</p><p><b>Evening:</b> ' + esc(day.evening) + '</p>' +
            '<p><b>Places:</b> ' + esc((day.places || []).join(' · ')) + '</p><p><b>Food:</b> ' + esc((day.restaurants || []).join(' · ')) + '</p></article>';
        }).join('') + '</div>' +
        '<p class="planner-disclaimer">' + esc(trip.plannerPlan.notice || 'Prices, opening hours, entry rules and availability can change. Confirm details with current official sources before booking.') + '</p>';
      savedPlanSection.hidden = false;
      var exportButton = $('trip-export-pdf');
      if (exportButton) exportButton.addEventListener('click', function () { window.print(); });
    }
    // migrate older expenses / polls that predate newer fields
    var migrated = false;
    trip.expenses.forEach(function (e) {
      if (!e.category) { e.category = 'miscellaneous'; migrated = true; }
    });
    trip.polls.forEach(function (p) {
      if (!p.category) { p.category = 'general'; migrated = true; }
    });
    if (migrated) save();

    var nDays = (pd(trip.start) && pd(trip.end)) ? Math.round((pd(trip.end) - pd(trip.start)) / 864e5) + 1 : 0;
    if (nDays > 0) $('it-day').max = nDays;

    function delBtn(act, id, extra) {
      return '<button type="button" class="btn small alt" data-act="' + act + '" data-id="' + esc(id) + '"' + (extra || '') +
        ' style="padding:2px 8px" aria-label="Remove">✕</button>';
    }

    /* ----- hero ----- */
    function renderHero() {
      document.title = trip.name + ' · Tripsyc';
      $('t-name').textContent = trip.name;
      var memoriesLink = $('trip-memories-link');
      var createAlbumLink = $('trip-create-album-link');
      var memoriesUrl = 'memories.html?tripId=' + encodeURIComponent(trip.id);
      if (memoriesLink) memoriesLink.href = memoriesUrl;
      if (createAlbumLink) createAlbumLink.href = memoriesUrl + '&createAlbum=1';
      var bits = [];
      bits.push((trip.from ? esc(trip.from) + ' → ' : '') + esc(trip.to));
      if (trip.start) bits.push(fd(trip.start) + ' – ' + fd(trip.end) + (nDays ? ' (' + nDays + (nDays === 1 ? ' day)' : ' days)') : ''));
      var joined = 1 + trip.crew.length;
      bits.push(joined + ' of ' + Math.max(trip.size, joined) + ' on board');
      if (trip.budget) bits.push(money(trip.budget) + ' per person');
      $('t-info').innerHTML = bits.join(' · ') +
        '<br><span class="muted">Invite code: <b>' + esc(trip.code) + '</b>' +
        (trip.moods && trip.moods.length ? ' · Mood: ' + esc(trip.moods.join(', ')) : '') + '</span>' +
        (trip.notes ? '<br><small>' + esc(trip.notes) + '</small>' : '');
    }

    /* ----- itinerary ----- */
    function fmtTime(t) {
      if (!t) return '—';
      var p = t.split(':'), h = parseInt(p[0], 10), ap = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      return h + ':' + p[1] + ' ' + ap;
    }
    function renderStops() {
      var list = $('stop-list'), empty = $('stop-empty');
      if (!trip.stops.length) { empty.style.display = ''; list.style.display = 'none'; list.innerHTML = ''; return; }
      empty.style.display = 'none'; list.style.display = '';
      var byDay = {};
      trip.stops.forEach(function (s) { (byDay[s.day] = byDay[s.day] || []).push(s); });
      var days = Object.keys(byDay).map(Number).sort(function (a, b) { return a - b; });
      list.innerHTML = days.map(function (d) {
        var label = 'Day ' + d;
        if (trip.start) {
          var dt = pd(trip.start); dt.setDate(dt.getDate() + d - 1);
          label += ' · ' + dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
        }
        var items = byDay[d].slice().sort(function (a, b) { return (a.time || '99:99').localeCompare(b.time || '99:99'); });
        return '<div class="day"><div class="card"><h3>' + esc(label) + '</h3><ul>' +
          items.map(function (s) {
            return '<li><b>' + esc(fmtTime(s.time)) + '</b><span>' + esc(s.what) +
              (s.notes ? '<br><small class="muted">' + esc(s.notes) + '</small>' : '') + ' ' +
              delBtn('del-stop', s.id, '') + '</span></li>';
          }).join('') + '</ul></div></div>';
      }).join('');
    }
    function renderTravelDetails() {
      var list = $('travel-list');
      if (!list) return;
      if (!trip.travelDetails.length) {
        list.style.display = 'none';
        list.innerHTML = '';
        return;
      }
      list.style.display = '';
      list.innerHTML = '<h3>Transport &amp; accommodation</h3>' + trip.travelDetails.map(function (detail) {
        var dates = [detail.startAt, detail.endAt].filter(Boolean).map(function (value) {
          var parsed = new Date(value);
          return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleString();
        }).filter(Boolean).join(' – ');
        var route = [detail.from, detail.to].filter(Boolean).join(' → ');
        return '<article class="vote"><span><span class="tag idea">' + esc(detail.type) + '</span> <b>' + esc(detail.title) + '</b>' +
          (detail.provider ? '<br><small class="muted">' + esc(detail.provider) + '</small>' : '') +
          (route ? '<br><small class="muted">' + esc(route) + '</small>' : '') +
          (dates ? '<br><small class="muted">' + esc(dates) + '</small>' : '') +
          (detail.reference ? '<br><small class="muted">Reference: ' + esc(detail.reference) + '</small>' : '') +
          (detail.amount != null ? '<br><small class="muted">' + money(detail.amount) + '</small>' : '') +
          (detail.notes ? '<br><small class="muted">' + esc(detail.notes) + '</small>' : '') +
          '</span>' + delBtn('del-travel', detail.id) + '</article>';
      }).join('');
    }

    /* ----- ideas & polls (Phase 5 group voting) ----- */
    var POLL_CAT_LABEL = { activity: 'Activity', destination: 'Destination', food: 'Food', general: 'General' };

    function crewVoterIds() {
      return trip.crew.map(function (c) { return c.name; });
    }

    function renderIdeas() {
      var il = $('idea-list'), pl = $('poll-list');
      if (trip.ideas.length) {
        var sorted = trip.ideas.slice().sort(function (a, b) { return b.voters.length - a.voters.length; });
        il.innerHTML = '<div class="side-card"><h3>Ideas</h3>' + sorted.map(function (i) {
          var mine = i.voters.indexOf(ME) > -1;
          return '<div class="vote"><span><span class="tag idea">' + esc(i.type) + '</span> ' + esc(i.title) +
            ' <small class="muted">by ' + esc(disp(i.by)) + '</small></span><span style="white-space:nowrap">' +
            '<button type="button" class="btn small ' + (mine ? 'pine' : 'alt') + '" data-act="vote-idea" data-id="' + esc(i.id) + '">▲ ' + i.voters.length + '</button> ' +
            delBtn('del-idea', i.id) + '</span></div>';
        }).join('') + '</div>';
      } else il.innerHTML = '';

      pl.innerHTML = trip.polls.map(function (p) {
        if (!p.category) p.category = 'general';
        var total = p.options.reduce(function (s, o) { return s + o.voters.length; }, 0);
        var catLabel = POLL_CAT_LABEL[p.category] || 'General';
        var leader = null, leaderVotes = -1;
        p.options.forEach(function (o) {
          if (o.voters.length > leaderVotes) { leaderVotes = o.voters.length; leader = o.text; }
        });
        return '<div class="side-card grp-poll">' +
          '<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">' +
            '<div><span class="tag idea">' + esc(catLabel) + '</span> <h3 style="display:inline;font-size:1.15rem">' + esc(p.question) + '</h3></div>' +
            '<span style="white-space:nowrap">' +
              '<button type="button" class="btn small alt" data-act="sim-poll" data-id="' + esc(p.id) + '" title="Simulate crew votes">Simulate votes</button> ' +
              delBtn('del-poll', p.id) +
            '</span></div>' +
          (total ? '<p class="muted" style="font-size:.78rem;margin:8px 0 4px">' + total + ' vote' + (total === 1 ? '' : 's') +
            (leader && leaderVotes > 0 ? ' · leading: <b>' + esc(leader) + '</b>' : '') + '</p>' : '<p class="muted" style="font-size:.78rem;margin:8px 0 4px">No votes yet — cast yours or simulate the crew</p>') +
          p.options.map(function (o, idx) {
            var pct = total ? Math.round(o.voters.length / total * 100) : 0;
            var mine = o.voters.indexOf(ME) > -1;
            var names = o.voters.map(function (v) { return disp(v); }).join(', ');
            return '<div class="vote"><span style="min-width:28%">' + esc(o.text) +
              (names ? '<br><small class="muted">' + esc(names) + '</small>' : '') + '</span>' +
              '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
              '<button type="button" class="btn small ' + (mine ? 'pine' : 'alt') + '" data-act="vote-poll" data-id="' + esc(p.id) + '" data-opt="' + idx + '">' +
              (mine ? '✓ ' : '') + o.voters.length + (pct ? ' · ' + pct + '%' : '') + '</button></div>';
          }).join('') + '</div>';
      }).join('');

      $('idea-empty').style.display = (trip.ideas.length || trip.polls.length) ? 'none' : '';
    }

    /* ----- money (Phase 4 dashboard) ----- */
    var editingExpId = null;

    function resetExpForm() {
      editingExpId = null;
      var hid = $('ex-edit-id');
      if (hid) hid.value = '';
      var title = $('exp-form-title');
      if (title) title.textContent = 'Log an expense';
      var sub = $('exp-submit');
      if (sub) sub.textContent = 'Add expense';
      var cancel = $('exp-cancel');
      if (cancel) cancel.style.display = 'none';
      var form = $('exp-form');
      if (form) form.reset();
      afterReset();
    }

    function startEditExpense(id) {
      var e = null;
      for (var i = 0; i < trip.expenses.length; i++) if (trip.expenses[i].id === id) { e = trip.expenses[i]; break; }
      if (!e) return;
      editingExpId = id;
      $('ex-edit-id').value = id;
      $('exp-form-title').textContent = 'Edit expense';
      $('exp-submit').textContent = 'Save changes';
      $('exp-cancel').style.display = '';
      $('ex-what').value = e.what;
      $('ex-amt').value = e.amount;
      $('ex-who').value = disp(e.paidBy);
      ensureCat(e);
      $('ex-cat').value = e.category;
      var splitVal = e.split || 'equal';
      [].forEach.call(document.querySelectorAll('input[name=split]'), function (r) {
        r.checked = r.value === splitVal;
      });
      toggleCustom();
      if (splitVal === 'custom') {
        var parts = [];
        Object.keys(e.shares).forEach(function (n) {
          parts.push(disp(n) + ': ' + e.shares[n]);
        });
        $('ex-custom').value = parts.join(', ');
      } else {
        $('ex-custom').value = '';
      }
      $('exp-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function renderMoney() {
      var total = totalSpent(trip);
      var cap = tripBudgetCap(trip);
      var remain = cap > 0 ? Math.max(0, Math.round((cap - total) * 100) / 100) : null;
      var pct = cap > 0 ? Math.min(100, Math.round(total / cap * 100)) : 0;

      $('m-total').textContent = money(total);
      $('m-total-note').textContent = trip.expenses.length
        ? (trip.expenses.length + ' expense' + (trip.expenses.length === 1 ? '' : 's'))
        : 'No expenses yet';

      if (cap > 0) {
        $('m-budget').textContent = money(cap);
        $('m-budget-note').textContent = money(trip.budget) + ' × ' + trip.size + ' people';
        $('m-remain').textContent = money(remain);
        $('m-remain-note').textContent = total > cap ? 'Over budget by ' + money(total - cap) : 'Left in the pot';
        if (total > cap) $('m-remain').style.color = 'var(--stamp)';
        else $('m-remain').style.color = '';
      } else {
        $('m-budget').textContent = '—';
        $('m-budget-note').textContent = 'No budget set for this trip';
        $('m-remain').textContent = '—';
        $('m-remain-note').textContent = 'Set a per-person budget when creating a trip';
        $('m-remain').style.color = '';
      }

      var bar = $('m-progress-bar');
      var track = $('m-progress-track');
      if (bar && track) {
        bar.style.width = (cap > 0 ? pct : 0) + '%';
        bar.className = pct >= 100 ? 'over' : (pct >= 80 ? 'warn' : '');
        track.setAttribute('aria-valuenow', pct);
        $('m-progress-pct').textContent = cap > 0 ? (pct + '% used') : 'No budget to track';
      }

      /* category chart (horizontal bars) */
      var byCat = spentByCategory(trip);
      var chartEl = $('m-cat-chart');
      var legendEl = $('m-cat-legend');
      if (total <= 0) {
        chartEl.innerHTML = '<p class="muted" style="padding:12px 0">Add expenses to see the breakdown.</p>';
        legendEl.innerHTML = '';
      } else {
        var maxCat = 0;
        EXP_CATS.forEach(function (c) { if (byCat[c.id] > maxCat) maxCat = byCat[c.id]; });
        chartEl.innerHTML = EXP_CATS.map(function (c) {
          var amt = byCat[c.id] || 0;
          if (amt <= 0) return '';
          var w = maxCat > 0 ? Math.round(amt / maxCat * 100) : 0;
          var share = Math.round(amt / total * 100);
          return '<div class="fin-bar-row">' +
            '<span class="fin-bar-label">' + esc(c.label) + '</span>' +
            '<div class="fin-bar-track"><i style="width:' + w + '%;background:' + c.color + '"></i></div>' +
            '<span class="fin-bar-amt">' + money(amt) + ' <span class="muted">(' + share + '%)</span></span>' +
            '</div>';
        }).join('');
        legendEl.innerHTML = EXP_CATS.filter(function (c) { return byCat[c.id] > 0; }).map(function (c) {
          return '<li><i style="background:' + c.color + '"></i>' + esc(c.label) + '</li>';
        }).join('');
      }

      /* AI tips */
      var tips = mockAiTips(trip);
      $('m-ai-tips').innerHTML = tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');

      /* contributions */
      var paid = paidByPerson(trip);
      var names = Object.keys(paid);
      var contribEl = $('m-contrib');
      if (!names.length) {
        contribEl.innerHTML = '<p class="muted">Individual contributions appear here.</p>';
      } else {
        names.sort(function (a, b) { return paid[b] - paid[a]; });
        var maxPaid = paid[names[0]] || 1;
        contribEl.innerHTML = names.map(function (n) {
          var w = Math.round(paid[n] / maxPaid * 100);
          return '<div class="fin-contrib">' +
            '<span class="fin-contrib-name">' + esc(disp(n)) + '</span>' +
            '<div class="fin-bar-track"><i style="width:' + w + '%;background:var(--pine)"></i></div>' +
            '<span class="fin-contrib-amt">' + money(paid[n]) + '</span></div>';
        }).join('');
      }

      /* settlements */
      var st = settlements(trip);
      if (!st.length) {
        $('m-bal-title').textContent = 'All square';
        $('m-bal-list').innerHTML = 'Nobody owes anything yet';
      } else {
        $('m-bal-title').textContent = 'Who owes whom';
        $('m-bal-list').innerHTML = st.map(function (s) {
          var cls = s.from === ME ? 'owe' : (s.to === ME ? 'get' : '');
          return '<div class="' + cls + '">' + esc(disp(s.from)) + ' ' + verb(s.from) + ' ' + esc(disp(s.to)) + ' ' + money(s.amt) + '</div>';
        }).join('');
      }

      /* expense table */
      var card = $('exp-card');
      if (!trip.expenses.length) {
        card.style.display = 'none';
        return;
      }
      card.style.display = '';
      $('exp-body').innerHTML = trip.expenses.slice().reverse().map(function (e) {
        ensureCat(e);
        var meta = catMeta(e.category);
        var n = Object.keys(e.shares).length;
        var splitLabel = e.split === 'equal' ? 'Equal ÷ ' + n : e.split === 'none' ? 'Just payer' : 'Custom';
        var expenseActions = e.isStayExpense || e.id.indexOf('stay-expense-') === 0
          ? '<small class="muted">From saved accommodation</small>'
          : '<button type="button" class="btn small alt" data-act="edit-exp" data-id="' + esc(e.id) + '">Edit</button> ' + delBtn('del-exp', e.id);
        return '<tr>' +
          '<td>' + esc(e.what) + '</td>' +
          '<td><span class="fin-cat-pill" style="background:' + meta.color + '">' + esc(meta.label) + '</span></td>' +
          '<td>' + esc(disp(e.paidBy)) + '</td>' +
          '<td>' + splitLabel + '</td>' +
          '<td class="amt">' + money(e.amount) + '</td>' +
          '<td class="fin-actions">' + expenseActions + '</td></tr>';
      }).join('');
    }

    /* ----- packing (Phase 5 shared checklist) ----- */
    var editingPackId = null;

    function resetPackForm() {
      editingPackId = null;
      var hid = $('pk-edit-id');
      if (hid) hid.value = '';
      var title = $('pack-form-title');
      if (title) title.textContent = 'Add to shared packing list';
      var sub = $('pack-submit');
      if (sub) sub.textContent = 'Add item';
      var cancel = $('pack-cancel');
      if (cancel) cancel.style.display = 'none';
      var form = $('pack-form');
      if (form) form.reset();
    }

    function startEditPack(id) {
      var item = null;
      for (var i = 0; i < trip.packing.length; i++) if (trip.packing[i].id === id) { item = trip.packing[i]; break; }
      if (!item) return;
      editingPackId = id;
      $('pk-edit-id').value = id;
      $('pack-form-title').textContent = 'Edit packing item';
      $('pack-submit').textContent = 'Save changes';
      $('pack-cancel').style.display = '';
      $('pk-item').value = item.item;
      $('pk-cat').value = item.category || 'Other';
      $('pk-who').value = item.assignee ? disp(item.assignee) : '';
      $('pack-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function renderPack() {
      var box = $('pack-list'), items = trip.packing;
      [].forEach.call(document.querySelectorAll('[data-starter]'), function (c) {
        c.checked = !!trip.checks[c.getAttribute('data-starter')];
      });

      var done = items.filter(function (i) { return i.done; }).length;
      var total = items.length;
      var pct = total ? Math.round(done / total * 100) : 0;
      if ($('pack-count')) $('pack-count').textContent = total + ' item' + (total === 1 ? '' : 's');
      if ($('pack-done')) $('pack-done').textContent = String(done);
      if ($('pack-progress-bar')) {
        $('pack-progress-bar').style.width = pct + '%';
        $('pack-progress-bar').className = pct >= 100 ? '' : (pct >= 70 ? 'warn' : '');
      }
      if ($('pack-progress-pct')) $('pack-progress-pct').textContent = pct + '% packed';

      if (!items.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
      box.style.display = '';
      var cats = {};
      items.forEach(function (i) { (cats[i.category] = cats[i.category] || []).push(i); });
      box.innerHTML = '<h3>Shared packing list</h3><p class="muted" style="margin-bottom:10px;font-size:.82rem">' + done + ' of ' + total + ' packed</p>' +
        Object.keys(cats).map(function (c) {
          return '<span class="label">' + esc(c) + '</span><ul class="check" style="margin:6px 0 16px">' +
            cats[c].map(function (i) {
              var who = i.assignee ? ' <small class="muted">· ' + esc(disp(i.assignee)) + '</small>' : '';
              return '<li style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
                '<label style="flex:1;min-width:140px"><input type="checkbox" data-pack="' + esc(i.id) + '"' +
                (i.done ? ' checked' : '') + '><span>' + esc(i.item) + who + '</span></label>' +
                '<span style="white-space:nowrap">' +
                '<button type="button" class="btn small alt" data-act="edit-pack" data-id="' + esc(i.id) + '">Edit</button> ' +
                delBtn('del-pack', i.id) + '</span></li>';
            }).join('') + '</ul>';
        }).join('');
    }

    /* ----- crew / group (Phase 5) ----- */
    var editingTaskId = null;

    function resetTaskForm() {
      editingTaskId = null;
      var hid = $('tk-edit-id');
      if (hid) hid.value = '';
      var title = $('task-form-title');
      if (title) title.textContent = 'Assign a task';
      var sub = $('task-submit');
      if (sub) sub.textContent = 'Add task';
      var cancel = $('task-cancel');
      if (cancel) cancel.style.display = 'none';
      var form = $('task-form');
      if (form) form.reset();
      if ($('tk-who')) $('tk-who').value = meName();
    }

    function startEditTask(id) {
      var t = null;
      for (var i = 0; i < trip.tasks.length; i++) if (trip.tasks[i].id === id) { t = trip.tasks[i]; break; }
      if (!t) return;
      editingTaskId = id;
      $('tk-edit-id').value = id;
      $('task-form-title').textContent = 'Edit task';
      $('task-submit').textContent = 'Save changes';
      $('task-cancel').style.display = '';
      $('tk-title').value = t.title;
      $('tk-who').value = disp(t.assignee);
      $('task-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function mockGroupTips(trip) {
      var tips = [];
      var crewN = 1 + (trip.crew || []).length;
      var openTasks = (trip.tasks || []).filter(function (t) { return !t.done; }).length;
      var doneTasks = (trip.tasks || []).filter(function (t) { return t.done; }).length;
      var openPolls = (trip.polls || []).filter(function (p) {
        return p.options.every(function (o) { return o.voters.indexOf(ME) < 0; });
      }).length;
      var packLeft = (trip.packing || []).filter(function (i) { return !i.done; }).length;
      var unassignedPack = (trip.packing || []).filter(function (i) { return !i.assignee && !i.done; }).length;

      if (crewN <= 1) {
        tips.push('Invite at least one friend so tasks, polls and packing can be shared across the group.');
      }
      if (openTasks === 0 && crewN > 1) {
        tips.push('No open tasks. Assign bookings, research or packing jobs so nothing falls through the cracks.');
      }
      if (openTasks >= 3) {
        tips.push(openTasks + ' tasks still open. Nudge assignees or rebalance workload before the trip.');
      }
      if (doneTasks > 0 && openTasks === 0) {
        tips.push('All tasks complete — nice. Post a final announcement with meetup time and key contacts.');
      }
      if (openPolls > 0) {
        tips.push(openPolls + ' poll' + (openPolls === 1 ? '' : 's') + ' waiting on your vote. Decide early so plans can lock in.');
      }
      if (packLeft > 5) {
        tips.push(packLeft + ' packing items still unchecked. Split the list by assigning items to crew members.');
      }
      if (unassignedPack >= 3) {
        tips.push(unassignedPack + ' packing items have no owner. Assign them so someone is responsible.');
      }
      if (!(trip.announcements || []).length && crewN > 1) {
        tips.push('No shared notes yet. Post the meeting point, emergency contacts or house rules for the group.');
      }
      if ((trip.polls || []).length === 0 && crewN > 1) {
        tips.push('Start a poll for food, activities or the next stop so the whole crew gets a say.');
      }
      if (!tips.length) {
        tips.push('Group looks coordinated. Keep tasks and packing updated as plans change.');
      }
      return tips.slice(0, 4);
    }

    function renderCrew() {
      var rows = '<div class="vote"><span><span class="avatars" style="display:inline-flex;margin:0 14px 0 0;vertical-align:middle"><span>' +
        esc(initials(meName())) + '</span></span><b>' + esc(meName()) + '</b> <small class="muted">(you)</small></span>' +
        '<span><span class="tag go">Organiser</span></span></div>';
      rows += trip.crew.map(function (c) {
        return '<div class="vote"><span><span class="avatars" style="display:inline-flex;margin:0 14px 0 0;vertical-align:middle"><span>' +
          esc(initials(c.name)) + '</span></span><b>' + esc(c.name) + '</b> <small class="muted">' + esc(c.email || '') + '</small></span>' +
          '<span style="white-space:nowrap"><span class="tag ' + (c.role === 'organiser' ? 'go' : 'idea') + '">' + (c.role === 'organiser' ? 'Organiser' : 'Traveller') + '</span>' +
          (c.status === 'invited' ? '<span class="tag wait">Invited</span>' : '') + ' ' + delBtn('del-crew', c.id) + '</span></div>';
      }).join('');
      $('crew-list').innerHTML = '<div class="side-card"><h3>Members (' + (1 + trip.crew.length) + ')</h3>' + rows + '</div>';
      $('crew-empty').style.display = trip.crew.length ? 'none' : '';

      /* AI tips */
      var tips = mockGroupTips(trip);
      if ($('grp-ai-tips')) {
        $('grp-ai-tips').innerHTML = tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
      }

      /* tasks */
      var taskCard = $('task-card'), taskList = $('task-list');
      if (taskCard && taskList) {
        if (!trip.tasks.length) {
          taskCard.style.display = 'none';
          taskList.innerHTML = '';
        } else {
          taskCard.style.display = '';
          var open = trip.tasks.filter(function (t) { return !t.done; }).length;
          taskList.innerHTML = '<p class="muted" style="font-size:.82rem;margin-bottom:10px">' + open + ' open · ' +
            (trip.tasks.length - open) + ' done</p>' +
            trip.tasks.slice().sort(function (a, b) { return (a.done === b.done) ? 0 : a.done ? 1 : -1; }).map(function (t) {
              return '<div class="grp-task' + (t.done ? ' done' : '') + '">' +
                '<label class="grp-task-main"><input type="checkbox" data-task="' + esc(t.id) + '"' + (t.done ? ' checked' : '') + '>' +
                '<span><b>' + esc(t.title) + '</b><br><small class="muted">' + esc(disp(t.assignee)) + '</small></span></label>' +
                '<span style="white-space:nowrap">' +
                '<button type="button" class="btn small alt" data-act="edit-task" data-id="' + esc(t.id) + '">Edit</button> ' +
                delBtn('del-task', t.id) + '</span></div>';
            }).join('');
        }
      }

      /* announcements */
      var anCard = $('announce-card'), anList = $('announce-list');
      if (anCard && anList) {
        if (!trip.announcements.length) {
          anCard.style.display = 'none';
          anList.innerHTML = '';
        } else {
          anCard.style.display = '';
          anList.innerHTML = trip.announcements.slice().reverse().map(function (a) {
            var when = a.at ? new Date(a.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
            return '<div class="grp-note">' +
              '<div class="grp-note-body">' + esc(a.text) + '</div>' +
              '<div class="grp-note-meta"><span>' + esc(disp(a.by)) + '</span>' +
              (when ? '<span class="muted">' + esc(when) + '</span>' : '') +
              delBtn('del-announce', a.id) + '</div></div>';
          }).join('');
        }
      }
    }

    function renderSavedStays() {
      var box = $('trip-saved-stays');
      var link = $('trip-find-stays-link');
      if (link) {
        link.href = 'stays.html?tripId=' + encodeURIComponent(trip.id) + (trip.to ? '&to=' + encodeURIComponent(trip.to) : '');
      }
      if (!box) return;
      if (!trip.savedStays || !trip.savedStays.length) {
        box.innerHTML = '<p class="muted">No stays shortlisted yet. Use <b>Find Stays</b> to search and save accommodations to this trip.</p>';
        return;
      }
      box.innerHTML = trip.savedStays.map(function (s) {
        var dates = s.checkIn && s.checkOut ? s.checkIn + ' → ' + s.checkOut : s.nights + ' night' + (s.nights === 1 ? '' : 's');
        return '<article class="vote"><span><span class="tag idea">' + esc(s.category) + '</span> <b>' + esc(s.name) + '</b>' +
          '<br><small class="muted">' + esc(s.address || s.destination) + '</small>' +
          '<br><small class="muted">' + esc(dates) + ' · ' + money(s.pricePerNight) + '/night · Total: <b>' + money(s.totalPrice) + '</b></small>' +
          (s.bookingUrl ? '<br><a target="_blank" rel="noopener" href="' + esc(s.bookingUrl) + '">Booking link ↗</a>' : '') +
          '</span>' + delBtn('del-saved-stay', s.id) + '</article>';
      }).join('');
    }
    function renderAll() { renderHero(); renderStops(); renderTravelDetails(); renderSavedStays(); renderIdeas(); renderMoney(); renderPack(); renderCrew(); }

    /* ----- forms ----- */
    var exWho = $('ex-who'), exCustomBox = $('custom-split'), exCustom = $('ex-custom');
    function toggleCustom() {
      var on = $('sp2').checked;
      exCustomBox.style.display = on ? '' : 'none';
      exCustom.required = on;
    }
    function afterReset() {
      if (exWho) exWho.value = meName();
      toggleCustom();
      if (!editingExpId) {
        var cat = $('ex-cat');
        if (cat) cat.value = 'miscellaneous';
      }
    }
    [].forEach.call(document.querySelectorAll('input[name=split]'), function (r) { r.addEventListener('change', toggleCustom); });

    var expCancel = $('exp-cancel');
    if (expCancel) expCancel.addEventListener('click', function () {
      resetExpForm();
    });

    function bind(id, fn) {
      var f = $(id);
      if (!f) return;
      if (id === 'crew-form') return;
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!f.checkValidity()) { f.reportValidity(); return; }
        if (fn(f) === false) return;
        save();
        if (id === 'exp-form') resetExpForm();
        else if (id === 'pack-form') resetPackForm();
        else if (id === 'task-form') resetTaskForm();
        else {
          f.reset();
          afterReset();
        }
        renderAll();
      });
    }

    var crewForm = $('crew-form');
    if (crewForm) crewForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!crewForm.checkValidity()) { crewForm.reportValidity(); return; }
      var name = crewForm.elements['name'].value.trim();
      var mail = crewForm.elements['email'].value.trim().toLowerCase();
      var role = crewForm.elements['role'].value;
      var status = $('crew-invite-status');
      var button = crewForm.querySelector('button[type="submit"]');
      if (trip.crew.some(function (c) { return c.email.toLowerCase() === mail; })) {
        fail(crewForm.elements['email'], 'That person is already in the crew.'); return;
      }
      if (data.user && data.user.email && data.user.email.toLowerCase() === mail) {
        fail(crewForm.elements['email'], 'That\'s your own email.'); return;
      }
      if (status) { status.hidden = false; status.textContent = 'Sending invitation…'; status.setAttribute('role', 'status'); }
      button.disabled = true;
      apiRequest('/trips/' + encodeURIComponent(trip.id) + '/invitations', {
        method: 'POST', body: JSON.stringify({ name: name, email: mail, role: role })
      }).then(function (result) {
        if (!result || !result.emailAccepted || !result.member) {
          throw new Error('The email provider did not confirm acceptance. Please try again.');
        }
        trip.crew.push(result.member);
        save();
        crewForm.reset();
        if (status) {
          status.setAttribute('role', 'status');
          status.textContent = 'Invitation email accepted by the provider and sent to ' + mail + '.';
        }
        renderAll();
      }).catch(function (error) {
        if (status) {
          status.hidden = false;
          status.setAttribute('role', 'alert');
          status.textContent = error.message || 'The invitation email could not be sent. Please try again.';
        }
      }).finally(function () { button.disabled = false; });
    });

    var packCancel = $('pack-cancel');
    if (packCancel) packCancel.addEventListener('click', function () { resetPackForm(); });
    var taskCancel = $('task-cancel');
    if (taskCancel) taskCancel.addEventListener('click', function () { resetTaskForm(); });

    bind('stop-form', function (f) {
      var day = parseInt(f.elements['day'].value, 10), what = f.elements['what'].value.trim();
      if (!day || day < 1 || !what) return false;
      trip.stops.push({ id: uid(), day: day, time: f.elements['time'].value, what: what, notes: f.elements['notes'].value.trim() });
    });

    bind('travel-form', function (f) {
      var title = f.elements['title'].value.trim();
      if (!title) return false;
      function dateValue(value) {
        if (!value) return '';
        var date = new Date(value);
        return Number.isNaN(date.getTime()) ? '' : date.toISOString();
      }
      var amount = f.elements['amount'].value;
      trip.travelDetails.push({
        id: uid(),
        type: f.elements['type'].value,
        title: title,
        provider: f.elements['provider'].value.trim(),
        from: f.elements['from'].value.trim(),
        to: f.elements['to'].value.trim(),
        reference: f.elements['reference'].value.trim(),
        startAt: dateValue(f.elements['startAt'].value),
        endAt: dateValue(f.elements['endAt'].value),
        amount: amount === '' ? null : Number(amount),
        currency: 'INR',
        notes: f.elements['notes'].value.trim()
      });
    });

    bind('idea-form', function (f) {
      var t = f.elements['idea'].value.trim();
      if (!t) return false;
      trip.ideas.push({ id: uid(), title: t, type: f.elements['type'].value, by: ME, voters: [ME] });
    });

    bind('poll-form', function (f) {
      var q = f.elements['question'].value.trim();
      var opts = ['o1', 'o2', 'o3'].map(function (k) { return f.elements[k].value.trim(); }).filter(Boolean);
      if (!q || opts.length < 2) return false;
      var cat = (f.elements['poll_cat'] && f.elements['poll_cat'].value) || 'general';
      trip.polls.push({
        id: uid(),
        question: q,
        category: cat,
        options: opts.map(function (t) { return { text: t, voters: [] }; })
      });
    });

    bind('exp-form', function (f) {
      var what = f.elements['what'].value.trim();
      var amount = Math.round(parseFloat(f.elements['amount'].value) * 100) / 100;
      var payer = canon(trip, f.elements['paid_by'].value);
      var split = f.elements['split'].value, shares = {};
      var category = (f.elements['category'] && f.elements['category'].value) || 'miscellaneous';
      if (!catMeta(category)) category = 'miscellaneous';
      if (!what || !(amount > 0) || !payer) return false;

      if (split === 'none') {
        shares[payer] = amount;
      } else if (split === 'equal') {
        var people = [ME].concat(trip.crew.map(function (c) { return canon(trip, c.name); }), [payer]);
        var seen = {}, uniq = [];
        people.forEach(function (n) { var k = n.toLowerCase(); if (!seen[k]) { seen[k] = 1; uniq.push(n); } });
        var each = Math.round(amount / uniq.length * 100) / 100, used = 0;
        uniq.forEach(function (n, i) {
          var s = i === uniq.length - 1 ? Math.round((amount - used) * 100) / 100 : each;
          shares[n] = s; used += s;
        });
      } else {
        var sum = 0, ok = true;
        exCustom.value.split(',').forEach(function (part) {
          part = part.trim();
          if (!part) return;
          var m = part.match(/^(.+?)\s*[:=]\s*(\d+(?:\.\d+)?)$/);
          if (!m) { ok = false; return; }
          var n = canon(trip, m[1]), a = parseFloat(m[2]);
          shares[n] = (shares[n] || 0) + a; sum += a;
        });
        if (!ok || !Object.keys(shares).length) { fail(exCustom, 'Use the format  Name: amount, Name: amount'); return false; }
        if (sum > amount + 0.001) { fail(exCustom, 'Those amounts add up to more than ' + money(amount) + '.'); return false; }
        var rest = Math.round((amount - sum) * 100) / 100;
        if (rest > 0) shares[payer] = (shares[payer] || 0) + rest; // payer covers the remainder
      }

      var payload = {
        what: what,
        amount: amount,
        paidBy: payer,
        split: split,
        shares: shares,
        category: category,
        at: Date.now()
      };

      if (editingExpId) {
        var found = false;
        trip.expenses.forEach(function (e) {
          if (e.id !== editingExpId) return;
          e.what = payload.what;
          e.amount = payload.amount;
          e.paidBy = payload.paidBy;
          e.split = payload.split;
          e.shares = payload.shares;
          e.category = payload.category;
          e.at = payload.at;
          found = true;
        });
        if (!found) trip.expenses.push({ id: uid(), what: payload.what, amount: payload.amount, paidBy: payload.paidBy, split: payload.split, shares: payload.shares, category: payload.category, at: payload.at });
        editingExpId = null;
      } else {
        trip.expenses.push({ id: uid(), what: payload.what, amount: payload.amount, paidBy: payload.paidBy, split: payload.split, shares: payload.shares, category: payload.category, at: payload.at });
      }
    });

    bind('pack-form', function (f) {
      var item = f.elements.namedItem('item').value.trim(); // 'item' clashes with elements.item()
      if (!item) return false;
      var category = f.elements['category'].value || 'Other';
      var rawAssignee = (f.elements['assignee'] && f.elements['assignee'].value || '').trim();
      var assignee = rawAssignee ? canon(trip, rawAssignee) : '';
      if (editingPackId) {
        var found = false;
        trip.packing.forEach(function (p) {
          if (p.id !== editingPackId) return;
          p.item = item;
          p.category = category;
          p.assignee = assignee;
          found = true;
        });
        if (!found) trip.packing.push({ id: uid(), item: item, category: category, assignee: assignee, done: false });
        editingPackId = null;
      } else {
        trip.packing.push({ id: uid(), item: item, category: category, assignee: assignee, done: false });
      }
    });

    bind('task-form', function (f) {
      var title = f.elements['title'].value.trim();
      var assignee = canon(trip, f.elements['assignee'].value);
      if (!title || !assignee) return false;
      if (editingTaskId) {
        var found = false;
        trip.tasks.forEach(function (t) {
          if (t.id !== editingTaskId) return;
          t.title = title;
          t.assignee = assignee;
          found = true;
        });
        if (!found) trip.tasks.push({ id: uid(), title: title, assignee: assignee, done: false, at: Date.now() });
        editingTaskId = null;
      } else {
        trip.tasks.push({ id: uid(), title: title, assignee: assignee, done: false, at: Date.now() });
      }
    });

    bind('announce-form', function (f) {
      var text = f.elements['text'].value.trim();
      if (!text) return false;
      trip.announcements.push({ id: uid(), text: text, by: ME, at: Date.now() });
    });

    /* ----- clicks & ticks ----- */
    document.querySelector('.main').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      var not = function (x) { return x.id !== id; };

      if (act === 'edit-exp') { startEditExpense(id); return; }
      if (act === 'edit-pack') { startEditPack(id); return; }
      if (act === 'edit-task') { startEditTask(id); return; }

      if (act === 'del-stop') trip.stops = trip.stops.filter(not);
      else if (act === 'del-idea') trip.ideas = trip.ideas.filter(not);
      else if (act === 'del-exp') {
        trip.expenses = trip.expenses.filter(not);
        if (editingExpId === id) resetExpForm();
      }
      else if (act === 'del-pack') {
        trip.packing = trip.packing.filter(not);
        if (editingPackId === id) resetPackForm();
      }
      else if (act === 'del-crew') trip.crew = trip.crew.filter(not);
      else if (act === 'del-task') {
        trip.tasks = trip.tasks.filter(not);
        if (editingTaskId === id) resetTaskForm();
      }
      else if (act === 'del-announce') trip.announcements = trip.announcements.filter(not);
      else if (act === 'del-travel') trip.travelDetails = trip.travelDetails.filter(not);
      else if (act === 'del-saved-stay') {
        apiRequest('/stays/saved/' + encodeURIComponent(id), { method: 'DELETE' }).then(function () {
          var removed = trip.savedStays.filter(function (s) { return s.id === id; })[0];
          trip.savedStays = trip.savedStays.filter(not);
          trip.expenses = trip.expenses.filter(function (expense) { return expense.id !== 'stay-expense-' + id; });
          if (removed && removed.travelDetailId) {
            trip.travelDetails = trip.travelDetails.filter(function (d) { return d.id !== removed.travelDetailId; });
          }
          cacheData();
          renderAll();
        }).catch(function (error) { showBackendStatus(error.message); });
        return;
      }
      else if (act === 'del-poll') {
        if (!confirm('Delete this poll?')) return;
        trip.polls = trip.polls.filter(not);
      } else if (act === 'vote-idea') {
        trip.ideas.forEach(function (i) {
          if (i.id !== id) return;
          var k = i.voters.indexOf(ME);
          if (k > -1) i.voters.splice(k, 1); else i.voters.push(ME);
        });
      } else if (act === 'vote-poll') {
        var opt = parseInt(b.getAttribute('data-opt'), 10);
        trip.polls.forEach(function (p) {
          if (p.id !== id) return;
          var already = p.options[opt].voters.indexOf(ME) > -1;
          p.options.forEach(function (o) { var k = o.voters.indexOf(ME); if (k > -1) o.voters.splice(k, 1); });
          if (!already) p.options[opt].voters.push(ME); // one vote per poll; click again to undo
        });
      } else if (act === 'sim-poll') {
        // Simulated crew votes for live demo results (frontend only)
        trip.polls.forEach(function (p) {
          if (p.id !== id) return;
          var voters = crewVoterIds();
          if (!voters.length) {
            // invent a couple of demo names if crew is empty
            voters = ['Asha', 'Ravi'];
          }
          voters.forEach(function (name) {
            // remove any existing vote by this member
            p.options.forEach(function (o) {
              var k = o.voters.indexOf(name);
              if (k > -1) o.voters.splice(k, 1);
            });
            var pick = Math.floor(Math.random() * p.options.length);
            p.options[pick].voters.push(name);
          });
        });
      } else return;

      save(); renderAll();
    });

    document.querySelector('.main').addEventListener('change', function (e) {
      var t = e.target;
      if (t.hasAttribute('data-pack')) {
        var id = t.getAttribute('data-pack');
        trip.packing.forEach(function (i) { if (i.id === id) i.done = t.checked; });
        save(); renderPack(); renderCrew(); // AI tips may mention packing
      } else if (t.hasAttribute('data-task')) {
        var tid = t.getAttribute('data-task');
        trip.tasks.forEach(function (task) { if (task.id === tid) task.done = t.checked; });
        save(); renderCrew();
      } else if (t.hasAttribute('data-starter')) {
        trip.checks[t.getAttribute('data-starter')] = t.checked;
        save();
      }
    });

    afterReset();
    if ($('tk-who')) $('tk-who').value = meName();
    renderAll();
  }

  function initLogoutLinks() {
    [].slice.call(document.querySelectorAll('a[href="login.html"]')).forEach(function (link) {
      if (!['log out', 'logout'].includes(link.textContent.trim().toLowerCase())) return;
      link.addEventListener('click', function (event) {
        event.preventDefault();
        flushRemoteState().catch(function (error) {
          showBackendStatus('Recent changes may not have saved: ' + error.message);
        }).then(function () {
          return isAuthenticated ? apiRequest('/auth/logout', { method: 'POST' }) : null;
        }).then(function () {
          isAuthenticated = false;
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(KEY);
          location.href = 'login.html';
        }).catch(function () {
          isAuthenticated = false;
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(KEY);
          location.href = 'login.html?logout=unconfirmed';
        });
      });
    });
  }

  function initProfile() {
    var form = $('profile-form');
    if (!form) return;
    if (!data.user) {
      var missingProfile = $('profile-status');
      if (missingProfile) {
        missingProfile.textContent = 'Sign in and connect to the backend to view or update your profile.';
        missingProfile.hidden = false;
      }
      [].forEach.call(form.querySelectorAll('input, button'), function (control) { control.disabled = true; });
      return;
    }
    form.elements['name'].value = data.user.name || '';
    form.elements['city'].value = data.user.city || '';
    var email = $('profile-email');
    if (email) email.textContent = data.user.email || '';
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var status = $('profile-status');
      apiRequest('/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.elements['name'].value.trim(),
          city: form.elements['city'].value.trim()
        })
      }).then(function (result) {
        data.user = result.user;
        cacheData();
        if (status) {
          status.textContent = 'Profile updated.';
          status.hidden = false;
        }
      }).catch(function (error) {
        if (status) {
          status.textContent = error.message || 'Could not update your profile.';
          status.hidden = false;
        }
      });
    });
  }

  /* ---------- boot ---------- */
  function initializePage() {
    if ($('login') || $('join')) initAuth();
    if ($('trip-form')) initCreate();
    if ($('trip-list') && $('c-up')) initDashboard();
    if ($('stop-form')) initTrip();
    if ($('profile-form')) initProfile();
    initLogoutLinks();
    document.dispatchEvent(new CustomEvent('tripsyc:state-ready', { detail: data }));
  }

  if ($('login') || $('join')) {
    initializePage();
  } else if ($('trip-list') || $('trip-form') || $('stop-form') || $('profile-form') || $('stay-search-form') || $('mem-root')) {
    apiRequest('/auth/me').then(function (result) {
      isAuthenticated = true;
      data.user = result.user;
      return apiRequest('/state');
    }).then(function (remoteState) {
      if (!remoteState || !Array.isArray(remoteState.trips)) throw new Error('The server returned invalid trip data.');
      data = remoteState;
      cacheData();
      showBackendStatus('');
      initializePage();
    }).catch(function (error) {
      if (error.status === 401) {
        localStorage.removeItem(TOKEN_KEY);
        location.href = 'login.html';
        return;
      }
      showBackendStatus(error.message || 'Could not load trips from the backend.');
      initializePage();
    });
  } else {
    apiRequest('/auth/me').then(function (result) {
      isAuthenticated = true;
      data.user = result.user;
    }).catch(function () {
      isAuthenticated = false;
    }).finally(function () {
      initializePage();
    });
  }
})();
