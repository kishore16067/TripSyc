/* ==========================================================
   Tripsyc — My Memories (memories.js)
   Albums, multi-photo & video upload, editing, deletion,
   and full-screen photo/video lightbox viewer.
   ========================================================== */
(function () {
  'use strict';

  var root = document.getElementById('mem-root');
  if (!root) return;

  var API_BASE = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  var API_ORIGIN = API_BASE.replace(/\/api$/, '');
  var MAX_BYTES = 50 * 1024 * 1024;
  var ALLOWED_MIME = [
    'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime'
  ];

  var state = {
    albums: [],
    memories: [],
    allAlbums: [],
    allMemories: [],
    trips: [],
    tripFilterId: '',
    selectedAlbumId: 'all',
    mediaFilter: 'all',
    searchQuery: '',
    lightboxIndex: -1,
    filteredMemories: []
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function mediaSrc(m) {
    if (!m || !m.mediaUrl) return '';
    return API_ORIGIN + m.mediaUrl;
  }

  function formatDate(d) {
    if (!d) return '';
    var parsed = new Date(d.length === 10 ? d + 'T00:00:00' : d);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatSize(bytes) {
    if (!bytes) return '';
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(bytes / 1024) + ' KB';
  }

  function apiRequest(route, options) {
    options = options || {};
    var headers = Object.assign({}, options.headers || {});
    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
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

  function populateDestinations() {
    var listEl = $('mem-destinations');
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

  /* ---------- Load Data ---------- */
  function setMemStatus(message, kind) {
    var status = $('mem-status');
    if (!status) return;
    status.textContent = message || '';
    status.className = 'mem-status' + (kind ? ' ' + kind : '');
    status.hidden = !message;
  }

  function activeTrip() {
    return state.trips.filter(function (trip) { return trip.id === state.tripFilterId; })[0] || null;
  }

  function loadAll(successMessage) {
    if (!state.allAlbums.length && !state.allMemories.length) setMemStatus('Loading your trip albums…', 'loading');
    return Promise.all([
      apiRequest('/memories/albums'),
      apiRequest('/memories')
    ]).then(function (results) {
      state.allAlbums = results[0].albums || [];
      state.allMemories = results[1].memories || [];
      var requestedTripId = new URLSearchParams(location.search).get('tripId') || '';
      state.tripFilterId = state.trips.some(function (trip) { return trip.id === requestedTripId; }) ? requestedTripId : '';
      if (state.tripFilterId) {
        state.albums = state.allAlbums.filter(function (album) { return album.tripId === state.tripFilterId; });
        var albumIds = new Set(state.albums.map(function (album) { return album.id; }));
        state.memories = state.allMemories.filter(function (memory) { return albumIds.has(memory.albumId); });
      } else {
        state.albums = state.allAlbums.slice();
        state.memories = state.allMemories.slice();
      }
      if (state.selectedAlbumId !== 'all' && !state.albums.some(function (a) { return a.id === state.selectedAlbumId; })) {
        state.selectedAlbumId = 'all';
      }
      var trip = activeTrip();
      var context = $('mem-trip-context');
      if (context) {
        context.textContent = trip ? 'Trip memories · ' + trip.name + (trip.to ? ' · ' + trip.to : '') : '';
        context.hidden = !trip;
      }
      setMemStatus(successMessage || '', successMessage ? 'success' : '');
      renderAlbums();
      renderGallery();
    }).catch(function (err) {
      if (err.status === 401) {
        location.href = 'login.html';
      } else {
        setMemStatus(err.message || 'Could not load your memories. Please try again.', 'error');
      }
    });
  }

  /* ---------- Render Albums ---------- */
  function renderAlbums() {
    var grid = $('mem-albums-grid');
    var stats = $('mem-summary-stats');
    if (!grid) return;

    var totalPhotos = state.memories.filter(function (m) { return m.mediaType === 'photo'; }).length;
    var totalVideos = state.memories.filter(function (m) { return m.mediaType === 'video'; }).length;
    var trip = activeTrip();
    if (stats) {
      stats.textContent = state.albums.length + ' album' + (state.albums.length === 1 ? '' : 's') +
        ' · ' + totalPhotos + ' photo' + (totalPhotos === 1 ? '' : 's') +
        ' · ' + totalVideos + ' video' + (totalVideos === 1 ? '' : 's');
    }

    var allCard =
      '<div class="mem-album-card' + (state.selectedAlbumId === 'all' ? ' on' : '') + '" data-select-album="all" tabindex="0" role="button">' +
        '<div class="mem-album-cover"><span class="mem-album-cover-icon">🎞️</span></div>' +
        '<div class="mem-album-body">' +
          '<h4>' + (trip ? 'All Memories · ' + esc(trip.name) : 'All Memories') + '</h4>' +
          '<p class="mem-album-meta">' + state.memories.length + ' item' + (state.memories.length === 1 ? '' : 's') + (trip ? ' in this trip' : ' across all trips') + '</p>' +
        '</div>' +
      '</div>';

    var cards = state.albums.map(function (a) {
      var coverHtml = '<span class="mem-album-cover-icon">📷</span>';
      if (a.coverMediaUrl) {
        var src = API_ORIGIN + a.coverMediaUrl;
        coverHtml = a.coverMediaType === 'video'
          ? '<video src="' + esc(src) + '#t=0.5" preload="metadata" muted playsinline></video>'
          : '<img src="' + esc(src) + '" alt="' + esc(a.name) + '">';
      }
      return '<div class="mem-album-card' + (state.selectedAlbumId === a.id ? ' on' : '') + '" data-select-album="' + esc(a.id) + '" tabindex="0" role="button">' +
        '<div class="mem-album-cover">' + coverHtml + '</div>' +
        '<div class="mem-album-body">' +
          '<h4>' + esc(a.name) + '</h4>' +
          '<p class="mem-album-meta">' +
            (a.tripName ? esc(a.tripName) + ' · ' : '') +
            (a.destination ? esc(a.destination) + ' · ' : '') +
            a.memoryCount + ' item' + (a.memoryCount === 1 ? '' : 's') +
            (a.travelDate ? ' · ' + esc(formatDate(a.travelDate)) : '') +
          '</p>' +
          '<div class="mem-album-actions">' +
            '<button type="button" class="mem-icon-chip" data-edit-album="' + esc(a.id) + '">Edit</button>' +
            '<button type="button" class="mem-icon-chip" data-del-album="' + esc(a.id) + '">Delete</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    grid.innerHTML = allCard + cards;
  }

  /* ---------- Render Gallery ---------- */
  function applyMemoryFilters() {
    var q = state.searchQuery.trim().toLowerCase();
    state.filteredMemories = state.memories.filter(function (m) {
      if (state.selectedAlbumId !== 'all' && m.albumId !== state.selectedAlbumId) return false;
      if (state.mediaFilter !== 'all' && m.mediaType !== state.mediaFilter) return false;
      if (q) {
        var hay = [m.caption, m.description, m.destination, m.albumName].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function renderGallery() {
    applyMemoryFilters();
    var grid = $('mem-grid');
    var empty = $('mem-empty');
    if (!grid || !empty) return;

    if (!state.filteredMemories.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    grid.innerHTML = state.filteredMemories.map(function (m, idx) {
      var src = mediaSrc(m);
      var mediaEl = m.mediaType === 'video'
        ? '<video src="' + esc(src) + '#t=0.5" preload="metadata" muted playsinline></video>' +
          '<div class="mem-play-overlay"><span class="mem-play-circle">▶</span></div>'
        : '<img src="' + esc(src) + '" alt="' + esc(m.caption) + '" loading="lazy">';

      var dateText = m.travelDate ? formatDate(m.travelDate) : formatDate(m.createdAt);

      return '<article class="mem-card" style="animation-delay:' + Math.min(idx * 35, 280) + 'ms">' +
        '<div class="mem-media-box" data-open-lb="' + idx + '">' +
          mediaEl +
          '<span class="mem-type-badge ' + (m.mediaType === 'video' ? 'video' : '') + '">' +
            (m.mediaType === 'video' ? 'Video' : 'Photo') +
          '</span>' +
        '</div>' +
        '<div class="mem-card-body">' +
          '<div>' +
            (m.albumName ? '<span class="tag idea">' + esc(m.albumName) + '</span>' : '') +
            '<h3 style="margin-top:6px">' + esc(m.caption || 'Untitled memory') + '</h3>' +
          '</div>' +
          (m.description ? '<p class="mem-card-desc">' + esc(m.description) + '</p>' : '') +
          '<div class="mem-card-meta">' +
            (m.destination ? '<span>📍 ' + esc(m.destination) + '</span>' : '') +
            (dateText ? '<span>📅 ' + esc(dateText) + '</span>' : '') +
          '</div>' +
          '<div class="mem-card-actions">' +
            '<button type="button" class="btn small pine" data-open-lb="' + idx + '">' + (m.mediaType === 'video' ? '▶ Play' : 'View') + '</button>' +
            '<button type="button" class="btn small alt" data-edit-mem="' + esc(m.id) + '">Edit</button>' +
            '<button type="button" class="btn small alt" data-del-mem="' + esc(m.id) + '">Delete</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- Modals ---------- */
  function openModal(title, html) {
    $('mem-modal-title').textContent = title;
    $('mem-modal-body').innerHTML = html;
    $('mem-modal-backdrop').hidden = false;
  }

  function closeModal() {
    $('mem-modal-backdrop').hidden = true;
    $('mem-modal-body').innerHTML = '';
  }

  function tripOptionsHtml(selectedTripId) {
    return '<option value="">Not linked to a trip</option>' + state.trips.map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (t.id === selectedTripId ? ' selected' : '') + '>' +
        esc(t.name) + (t.to ? ' · ' + esc(t.to) : '') + '</option>';
    }).join('');
  }

  function openAlbumModal(album) {
    var isEdit = Boolean(album);
    var selectedTripId = isEdit ? album.tripId : state.tripFilterId;
    var selectedTrip = state.trips.filter(function (trip) { return trip.id === selectedTripId; })[0] || null;
    var albumName = isEdit ? album.name : (selectedTrip ? selectedTrip.name + ' Memories' : '');
    var albumDestination = isEdit ? album.destination : (selectedTrip ? selectedTrip.to : '');
    var albumDate = isEdit ? album.travelDate : (selectedTrip ? selectedTrip.start : '');
    var html =
      '<div class="mem-error" id="alb-err" hidden></div>' +
      '<form id="mem-album-form"' + (isEdit ? ' data-album-id="' + esc(album.id) + '"' : '') + '>' +
        '<div class="field">' +
          '<label class="label" for="alb-name">Album name</label>' +
          '<div class="in"><input id="alb-name" name="name" type="text" maxlength="120" required placeholder="e.g. Madurai Trip 2026" value="' + esc(albumName) + '"></div>' +
        '</div>' +
        '<div class="row2">' +
          '<div class="field">' +
            '<label class="label" for="alb-dest">Destination</label>' +
            '<div class="in"><input id="alb-dest" name="destination" type="text" list="mem-destinations" maxlength="160" placeholder="e.g. Madurai" value="' + esc(albumDestination || '') + '"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label class="label" for="alb-date">Travel date</label>' +
            '<div class="in"><input id="alb-date" name="travelDate" type="date" value="' + esc(albumDate || '') + '"></div>' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label class="label" for="alb-trip">Link to a trip (optional)</label>' +
          '<select id="alb-trip" name="tripId">' + tripOptionsHtml(selectedTripId || '') + '</select>' +
        '</div>' +
        '<div class="field">' +
          '<label class="label" for="alb-desc">Description</label>' +
          '<textarea id="alb-desc" name="description" maxlength="2000" placeholder="Notes about this trip album…">' + esc(isEdit ? album.description : '') + '</textarea>' +
        '</div>' +
        '<button type="submit" class="btn pine">' + (isEdit ? 'Save album' : 'Create album') + '</button>' +
      '</form>';

    openModal(isEdit ? 'Edit album' : 'Create Album', html);
    if (!isEdit) {
      $('alb-trip').addEventListener('change', function () {
        var trip = state.trips.filter(function (item) { return item.id === this.value; }, this)[0];
        if (!trip) return;
        $('alb-dest').value = trip.to || '';
        $('alb-date').value = trip.start || '';
        if (!$('alb-name').value || / Memories$/.test($('alb-name').value)) $('alb-name').value = trip.name + ' Memories';
      });
    }
  }

  function openUploadModal() {
    var albumOpts = state.albums.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === state.selectedAlbumId ? ' selected' : '') + '>' +
        esc(a.name) + (a.destination ? ' (' + esc(a.destination) + ')' : '') + '</option>';
    }).join('');

    var html =
      '<div class="mem-error" id="up-err" hidden></div>' +
      '<form id="mem-upload-form">' +
        '<div class="mem-dropzone" id="up-dropzone">' +
          '<input type="file" id="up-files" name="files" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime">' +
          '<p class="hand" style="font-size:1.4rem">drop photos &amp; videos here</p>' +
          '<p><b>Click to choose multiple photos or videos</b> (up to 12 files, 50 MB max each)</p>' +
          '<small class="muted">Supports JPEG, PNG, WebP, GIF, MP4, WebM, MOV</small>' +
        '</div>' +
        '<div class="mem-preview-strip" id="up-previews" hidden></div>' +
        '<div class="row2">' +
          '<div class="field">' +
            '<label class="label" for="up-album">Album</label>' +
            '<select id="up-album" name="albumId">' +
              albumOpts +
              '<option value="__new__">+ Create a new album…</option>' +
            '</select>' +
          '</div>' +
          '<div class="field" id="up-new-album-wrap"' + (state.albums.length ? ' hidden' : '') + '>' +
            '<label class="label" for="up-new-album">New album name</label>' +
            '<div class="in"><input id="up-new-album" name="newAlbumName" type="text" maxlength="120" placeholder="e.g. Madurai Trip 2026" value="' + esc((activeTrip() && activeTrip().name + ' Memories') || '') + '"></div>' +
          '</div>' +
        '</div>' +
        '<div class="row2">' +
          '<div class="field">' +
            '<label class="label" for="up-caption">Caption</label>' +
            '<div class="in"><input id="up-caption" name="caption" type="text" maxlength="240" placeholder="e.g. Meenakshi Amman Temple"></div>' +
            '<span class="hint">Leave blank to use each filename automatically.</span>' +
          '</div>' +
          '<div class="field">' +
            '<label class="label" for="up-dest">Destination</label>' +
            '<div class="in"><input id="up-dest" name="destination" type="text" list="mem-destinations" maxlength="160" placeholder="e.g. Madurai" value="' + esc((activeTrip() && activeTrip().to) || '') + '"></div>' +
          '</div>' +
        '</div>' +
        '<div class="row2">' +
          '<div class="field">' +
            '<label class="label" for="up-date">Travel date</label>' +
            '<div class="in"><input id="up-date" name="travelDate" type="date"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label class="label" for="up-desc">Description</label>' +
            '<div class="in"><input id="up-desc" name="description" type="text" maxlength="2000" placeholder="Story behind this moment…"></div>' +
          '</div>' +
        '</div>' +
        '<button type="submit" class="btn" id="up-submit">Upload memories</button>' +
      '</form>';

    openModal('Upload Memories', html);

    var drop = $('up-dropzone');
    var input = $('up-files');
    var previews = $('up-previews');
    var albumSel = $('up-album');
    var newWrap = $('up-new-album-wrap');
    var selectedFiles = [];

    if (!state.albums.length) {
      albumSel.value = '__new__';
      newWrap.hidden = false;
    }

    albumSel.addEventListener('change', function () {
      newWrap.hidden = albumSel.value !== '__new__';
    });

    function handleFiles(fileList) {
      var errEl = $('up-err');
      errEl.hidden = true;
      var arr = [].slice.call(fileList || []);
      for (var i = 0; i < arr.length; i++) {
        if (ALLOWED_MIME.indexOf(arr[i].type.toLowerCase()) < 0) {
          errEl.textContent = 'Unsupported file "' + arr[i].name + '". Use JPEG, PNG, WebP, GIF, MP4, WebM, or MOV.';
          errEl.hidden = false;
          return;
        }
        if (arr[i].size > MAX_BYTES) {
          errEl.textContent = '"' + arr[i].name + '" exceeds the 50 MB size limit.';
          errEl.hidden = false;
          return;
        }
      }
      selectedFiles = arr.slice(0, 12);
      if (!selectedFiles.length) {
        previews.hidden = true;
        previews.innerHTML = '';
        return;
      }
      previews.hidden = false;
      previews.innerHTML = selectedFiles.map(function (f) {
        var url = URL.createObjectURL(f);
        var isVid = f.type.indexOf('video/') === 0;
        return '<div class="mem-preview-item">' +
          (isVid
            ? '<video src="' + url + '" muted playsinline></video>'
            : '<img src="' + url + '" alt="' + esc(f.name) + '">') +
          '<span title="' + esc(f.name) + '">' + esc(f.name) + ' (' + formatSize(f.size) + ')</span>' +
        '</div>';
      }).join('');
    }

    drop.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () { handleFiles(input.files); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('drag'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      drop.classList.remove('drag');
      if (e.dataTransfer && e.dataTransfer.files) {
        handleFiles(e.dataTransfer.files);
      }
    });

    $('mem-upload-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var errEl = $('up-err');
      errEl.hidden = true;
      var filesToSend = selectedFiles.length ? selectedFiles : [].slice.call(input.files || []);
      if (!filesToSend.length) {
        errEl.textContent = 'Select at least one photo or video to upload.';
        errEl.hidden = false;
        return;
      }

      var fd = new FormData();
      filesToSend.forEach(function (f) { fd.append('files', f); });
      if (albumSel.value && albumSel.value !== '__new__') {
        fd.append('albumId', albumSel.value);
      } else {
        var newName = $('up-new-album').value.trim();
        if (!newName) {
          errEl.textContent = 'Enter a name for the new album.';
          errEl.hidden = false;
          return;
        }
        fd.append('newAlbumName', newName);
        if (state.tripFilterId) fd.append('tripId', state.tripFilterId);
      }
      fd.append('caption', $('up-caption').value.trim());
      fd.append('description', $('up-desc').value.trim());
      fd.append('destination', $('up-dest').value.trim());
      fd.append('travelDate', $('up-date').value);

      var btn = $('up-submit');
      btn.disabled = true;
      btn.textContent = 'Uploading…';

      apiRequest('/memories', { method: 'POST', body: fd }).then(function (res) {
        if (res.albumId) state.selectedAlbumId = res.albumId;
        closeModal();
        var trip = activeTrip();
        return loadAll(trip ? 'Memories uploaded to ' + trip.name + '.' : 'Memories uploaded.');
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Upload memories';
        errEl.textContent = err.message || 'Upload failed.';
        errEl.hidden = false;
        setMemStatus(err.message || 'Upload failed.', 'error');
      });
    });
  }

  function openEditMemoryModal(mem) {
    var albumOpts = state.albums.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === mem.albumId ? ' selected' : '') + '>' + esc(a.name) + '</option>';
    }).join('');

    var html =
      '<div class="mem-error" id="ed-err" hidden></div>' +
      '<form id="mem-edit-form" data-memory-id="' + esc(mem.id) + '">' +
        '<div class="field">' +
          '<label class="label" for="ed-album">Album</label>' +
          '<select id="ed-album" name="albumId">' + albumOpts + '</select>' +
        '</div>' +
        '<div class="row2">' +
          '<div class="field">' +
            '<label class="label" for="ed-caption">Caption</label>' +
            '<div class="in"><input id="ed-caption" name="caption" type="text" maxlength="240" value="' + esc(mem.caption) + '"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label class="label" for="ed-dest">Destination</label>' +
            '<div class="in"><input id="ed-dest" name="destination" type="text" list="mem-destinations" maxlength="160" value="' + esc(mem.destination) + '"></div>' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label class="label" for="ed-date">Travel date</label>' +
          '<div class="in"><input id="ed-date" name="travelDate" type="date" value="' + esc(mem.travelDate) + '"></div>' +
        '</div>' +
        '<div class="field">' +
          '<label class="label" for="ed-desc">Description</label>' +
          '<textarea id="ed-desc" name="description" maxlength="2000">' + esc(mem.description) + '</textarea>' +
        '</div>' +
        '<button type="submit" class="btn pine">Save changes</button>' +
      '</form>';

    openModal('Edit memory', html);
  }

  /* ---------- Lightbox Viewer ---------- */
  function openLightbox(index) {
    if (index < 0 || index >= state.filteredMemories.length) return;
    state.lightboxIndex = index;
    var m = state.filteredMemories[index];
    var src = mediaSrc(m);

    $('lb-caption').textContent = m.caption || 'Untitled memory';
    $('lb-meta').textContent = [
      m.albumName,
      m.destination,
      m.travelDate ? formatDate(m.travelDate) : formatDate(m.createdAt)
    ].filter(Boolean).join(' · ');

    $('lb-media').innerHTML = m.mediaType === 'video'
      ? '<video id="lb-active-media" src="' + esc(src) + '" controls autoplay playsinline></video>'
      : '<img id="lb-active-media" src="' + esc(src) + '" alt="' + esc(m.caption) + '">';

    $('lb-desc').textContent = m.description || '';
    $('lb-prev').style.visibility = state.filteredMemories.length > 1 ? 'visible' : 'hidden';
    $('lb-next').style.visibility = state.filteredMemories.length > 1 ? 'visible' : 'hidden';
    $('mem-lightbox').hidden = false;
  }

  function closeLightbox() {
    var vid = document.querySelector('#lb-media video');
    if (vid && vid.pause) vid.pause();
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
    $('mem-lightbox').hidden = true;
    $('lb-media').innerHTML = '';
    state.lightboxIndex = -1;
  }

  /* ---------- Event Wiring ---------- */
  $('mem-album-btn').addEventListener('click', function () { openAlbumModal(null); });
  $('mem-upload-btn').addEventListener('click', openUploadModal);
  $('mem-empty-album').addEventListener('click', function () { openAlbumModal(null); });
  $('mem-empty-upload').addEventListener('click', openUploadModal);

  $('mem-albums-grid').addEventListener('click', function (e) {
    var editBtn = e.target.closest('[data-edit-album]');
    if (editBtn) {
      e.stopPropagation();
      var aid = editBtn.getAttribute('data-edit-album');
      var alb = state.albums.filter(function (a) { return a.id === aid; })[0];
      if (alb) openAlbumModal(alb);
      return;
    }
    var delBtn = e.target.closest('[data-del-album]');
    if (delBtn) {
      e.stopPropagation();
      var did = delBtn.getAttribute('data-del-album');
      var target = state.albums.filter(function (a) { return a.id === did; })[0];
      if (!target || !confirm('Delete album "' + target.name + '" and all photos/videos inside it?')) return;
      apiRequest('/memories/albums/' + encodeURIComponent(did), { method: 'DELETE' }).then(function () {
        if (state.selectedAlbumId === did) state.selectedAlbumId = 'all';
        return loadAll('Album deleted.');
      }).catch(function (err) { alert(err.message || 'Could not delete album.'); });
      return;
    }
    var card = e.target.closest('[data-select-album]');
    if (card) {
      state.selectedAlbumId = card.getAttribute('data-select-album');
      renderAlbums();
      renderGallery();
    }
  });

  document.querySelectorAll('[data-media-filter]').forEach(function (pill) {
    pill.addEventListener('click', function () {
      state.mediaFilter = pill.getAttribute('data-media-filter');
      document.querySelectorAll('[data-media-filter]').forEach(function (p) {
        p.classList.toggle('on', p.getAttribute('data-media-filter') === state.mediaFilter);
      });
      renderGallery();
    });
  });

  $('mem-search').addEventListener('input', function () {
    state.searchQuery = this.value;
    renderGallery();
  });

  $('mem-grid').addEventListener('click', function (e) {
    var lbTrigger = e.target.closest('[data-open-lb]');
    if (lbTrigger) {
      openLightbox(parseInt(lbTrigger.getAttribute('data-open-lb'), 10));
      return;
    }
    var editBtn = e.target.closest('[data-edit-mem]');
    if (editBtn) {
      var id = editBtn.getAttribute('data-edit-mem');
      var mem = state.memories.filter(function (m) { return m.id === id; })[0];
      if (mem) openEditMemoryModal(mem);
      return;
    }
    var delBtn = e.target.closest('[data-del-mem]');
    if (delBtn) {
      var did = delBtn.getAttribute('data-del-mem');
      if (!confirm('Delete this memory permanently?')) return;
      apiRequest('/memories/' + encodeURIComponent(did), { method: 'DELETE' }).then(function () {
        return loadAll('Memory deleted.');
      }).catch(function (err) { alert(err.message || 'Could not delete memory.'); });
    }
  });

  $('mem-modal-close').addEventListener('click', closeModal);
  $('mem-modal-backdrop').addEventListener('click', function (e) {
    if (e.target === $('mem-modal-backdrop')) closeModal();
  });

  $('mem-modal-body').addEventListener('submit', function (e) {
    var albForm = e.target.closest('#mem-album-form');
    if (albForm) {
      e.preventDefault();
      var aid = albForm.getAttribute('data-album-id');
      var payload = {
        name: albForm.elements['name'].value.trim(),
        destination: albForm.elements['destination'].value.trim(),
        travelDate: albForm.elements['travelDate'].value,
        tripId: albForm.elements['tripId'].value || null,
        description: albForm.elements['description'].value.trim()
      };
      var submitBtn = albForm.querySelector('[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = aid ? 'Saving album…' : 'Creating album…'; }
      setMemStatus(aid ? 'Saving album…' : 'Creating trip album…', 'loading');
      apiRequest(aid ? '/memories/albums/' + encodeURIComponent(aid) : '/memories/albums', {
        method: aid ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      }).then(function (res) {
        if (res.album && res.album.id) state.selectedAlbumId = res.album.id;
        closeModal();
        var trip = state.trips.filter(function (item) { return item.id === payload.tripId; })[0];
        return loadAll(aid ? 'Album updated.' : (trip ? 'Album created for ' + trip.name + '.' : 'Album created.'));
      }).catch(function (err) {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = aid ? 'Save album' : 'Create album'; }
        var errEl = $('alb-err');
        if (errEl) { errEl.textContent = err.message || 'Could not save album.'; errEl.hidden = false; }
        setMemStatus(err.message || 'Could not save album.', 'error');
      });
      return;
    }

    var edForm = e.target.closest('#mem-edit-form');
    if (edForm) {
      e.preventDefault();
      var mid = edForm.getAttribute('data-memory-id');
      var payload2 = {
        albumId: edForm.elements['albumId'].value,
        caption: edForm.elements['caption'].value.trim(),
        destination: edForm.elements['destination'].value.trim(),
        travelDate: edForm.elements['travelDate'].value,
        description: edForm.elements['description'].value.trim()
      };
      apiRequest('/memories/' + encodeURIComponent(mid), {
        method: 'PATCH',
        body: JSON.stringify(payload2)
      }).then(function () {
        closeModal();
        return loadAll('Memory updated.');
      }).catch(function (err) {
        var errEl = $('ed-err');
        if (errEl) { errEl.textContent = err.message || 'Could not update memory.'; errEl.hidden = false; }
      });
    }
  });

  /* Lightbox Controls */
  $('lb-close').addEventListener('click', closeLightbox);
  $('lb-prev').addEventListener('click', function () {
    if (!state.filteredMemories.length) return;
    var next = (state.lightboxIndex - 1 + state.filteredMemories.length) % state.filteredMemories.length;
    openLightbox(next);
  });
  $('lb-next').addEventListener('click', function () {
    if (!state.filteredMemories.length) return;
    var next = (state.lightboxIndex + 1) % state.filteredMemories.length;
    openLightbox(next);
  });
  $('lb-edit').addEventListener('click', function () {
    var mem = state.filteredMemories[state.lightboxIndex];
    if (!mem) return;
    closeLightbox();
    openEditMemoryModal(mem);
  });
  $('lb-fullscreen').addEventListener('click', function () {
    var el = $('mem-lightbox');
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(function () {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(function () {});
    }
  });

  document.addEventListener('keydown', function (e) {
    if (!$('mem-lightbox').hidden) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') $('lb-prev').click();
      else if (e.key === 'ArrowRight') $('lb-next').click();
      return;
    }
    if (e.key === 'Escape' && !$('mem-modal-backdrop').hidden) closeModal();
  });

  /* ---------- Boot ---------- */
  populateDestinations();
  document.addEventListener('tripsyc:state-ready', function (ev) {
    var d = ev.detail || {};
    state.trips = d.trips || [];
    loadAll().then(function () {
      if (new URLSearchParams(location.search).get('createAlbum') === '1' && state.tripFilterId) openAlbumModal(null);
    });
  });
})();
