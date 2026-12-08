/* ==========================================================
   Tripsyc — built-in travel guide with account-synced conversation history.
   Rules-based responses run locally; saved history uses the backend when signed in.
   Include on: dashboard, create-trip, trip, explore.
   ========================================================== */
(function () {
  'use strict';

  /* ---------- Config ---------- */
  var HISTORY_KEY = 'tripsync_chat_v1';
  var DATA_KEY = 'tripsync_data_v1';
  var API_BASE = (window.TRIPSYNC_API_BASE || '/api').replace(/\/$/, '');
  var MAX_HISTORY = 60; // messages to persist

  /* ---------- State ---------- */
  var isOpen = false;
  var isTyping = false;
  var history = [];
  var suggestionsDismissed = false;
  var accountAvailable = false;
  var externalAIEnabled = false;
  var conversationId = null;

  /* ---------- DOM refs ---------- */
  var fab, window_, msgArea, inputEl, sendBtn, typingEl, ctxStrip, suggestionsEl;

  /* ---------- Helpers ---------- */
  function readData() {
    try {
      var d = JSON.parse(localStorage.getItem(DATA_KEY));
      if (d && Array.isArray(d.trips)) return d;
    } catch (e) {}
    return { trips: [], current: null, user: null };
  }

  function chatRequest(route, options) {
    options = options || {};
    return fetch(API_BASE + route, {
      method: options.method || 'GET',
      credentials: 'include',
      headers: options.body ? { 'Content-Type': 'application/json' } : {},
      body: options.body
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        if (!response.ok) {
          var error = new Error(body.error || 'Chat history could not be saved.');
          error.status = response.status;
          throw error;
        }
        return body;
      });
    });
  }

  function showSyncStatus(message) {
    var status = document.getElementById('chat-sync-status');
    if (status) status.textContent = message;
  }

  function plainText(html) {
    var node = document.createElement('div');
    node.innerHTML = html;
    return (node.textContent || node.innerText || '').trim();
  }

  function syncConversation() {
    chatRequest('/auth/me').then(function () {
      accountAvailable = true;
      return Promise.all([
        chatRequest('/chat/capabilities'),
        chatRequest('/chat/conversations')
      ]);
    }).then(function (results) {
      if (!results) return;
      externalAIEnabled = Boolean(results[0].externalAIEnabled);
      var mode = document.getElementById('chat-mode');
      if (mode && externalAIEnabled) mode.textContent = 'AI provider connected';
      var result = results[1];
      if (!result.conversations.length) {
        history = [];
        saveHistory();
        msgArea.innerHTML = '';
        showWelcome();
        showSyncStatus('Signed in · history sync is on');
        return;
      }
      conversationId = result.conversations[0].id;
      return chatRequest('/chat/conversations/' + encodeURIComponent(conversationId) + '/messages').then(function (response) {
        history = response.messages.slice(-MAX_HISTORY).map(function (message) {
          var when = new Date(message.createdAt);
          return {
            role: message.role === 'user' ? 'user' : 'bot',
            html: '<p>' + esc(message.content).replace(/\n/g, '<br>') + '</p>',
            ts: Number.isNaN(when.getTime()) ? timeStr() : when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          };
        });
        saveHistory();
        msgArea.innerHTML = '';
        if (history.length) restoreHistory();
        else showWelcome();
        showSyncStatus('Signed in · history sync is on');
      });
    }).catch(function (error) {
      if (error.status === 401) {
        showSyncStatus('Sign in to sync conversation history.');
        return;
      }
      showSyncStatus('History sync unavailable: ' + error.message);
    });
  }

  function persistConversation(userText, assistantHtml) {
    if (!accountAvailable) return;
    var ready = conversationId
      ? Promise.resolve(conversationId)
      : chatRequest('/chat/conversations', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Travel planning',
          tripId: getPageContext().trip ? getPageContext().trip.id : undefined
        })
      }).then(function (result) {
        conversationId = result.conversation.id;
        return conversationId;
      });
    ready.then(function (id) {
      return chatRequest('/chat/conversations/' + encodeURIComponent(id) + '/messages', {
        method: 'POST',
        body: JSON.stringify({
          userMessage: userText,
          assistantMessage: plainText(assistantHtml)
        })
      });
    }).then(function () {
      showSyncStatus('Signed in · history synced');
    }).catch(function (error) {
      showSyncStatus('History could not be saved: ' + error.message);
    });
  }

  function responseMarkup(text) {
    return '<p>' + esc(text).replace(/\n/g, '<br>') + '</p>';
  }

  function readHistory() {
    try {
      var h = JSON.parse(localStorage.getItem(HISTORY_KEY));
      if (Array.isArray(h)) return h;
    } catch (e) {}
    return [];
  }

  function saveHistory() {
    try {
      var trimmed = history.slice(-MAX_HISTORY);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    } catch (e) {}
  }

  function esc(s) {
    var d = document.createElement('div');
    d.textContent = String(s == null ? '' : s);
    return d.innerHTML;
  }

  function timeStr() {
    var now = new Date();
    var h = now.getHours(), m = now.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return h + ':' + ('0' + m).slice(-2) + ' ' + ap;
  }

  function money(n) {
    return '\u20b9' + Number(n).toLocaleString('en-IN');
  }

  /* ---------- Context detection ---------- */
  function getPageContext() {
    var page = location.pathname.split('/').pop() || 'index.html';
    var data = readData();
    var trip = null;

    // Try to find current trip from URL or data.current
    try {
      var params = new URLSearchParams(location.search);
      var id = params.get('id') || data.current;
      if (id && data.trips) {
        for (var i = 0; i < data.trips.length; i++) {
          if (data.trips[i].id === id) { trip = data.trips[i]; break; }
        }
      }
    } catch (e) {}

    return { page: page, trip: trip, data: data };
  }

  /* ---------- AI response engine ---------- */
  var responses = {
    // Destinations / recommendations
    destinations: {
      patterns: ['destination', 'where', 'suggest', 'recommend', 'go', 'visit', 'place', 'discover', 'best place', 'which place'],
      handler: function (q, ctx) {
        var moods = '';
        if (ctx.trip && ctx.trip.moods && ctx.trip.moods.length) {
          moods = ctx.trip.moods.join(', ');
        }
        var base = moods
          ? '<p>Based on your <b>' + moods + '</b> vibe, here are some top picks:</p>'
          : '<p>Here are some handpicked Indian destinations for every kind of traveller:</p>';
        var suggestions = pickDestinations(q, 6);
        var list = '<ul>' + suggestions.map(function (d) { return '<li><b>' + d.name + '</b> — ' + d.why + '</li>'; }).join('') + '</ul>';
        var actions = '<div class="msg-actions"><button class="msg-action-chip" data-ask="Tell me more about ' + suggestions[0].name + '">More on ' + suggestions[0].name + '</button><button class="msg-action-chip" data-ask="Best time to visit ' + suggestions[1].name + '">Best time for ' + suggestions[1].name + '</button><button class="msg-action-chip" data-ask="Budget for a week in ' + suggestions[0].name + '">Budget guide</button></div>';
        return base + list + actions;
      }
    },

    // Itinerary
    itinerary: {
      patterns: ['itinerary', 'plan', 'schedule', 'day by day', 'days', 'agenda', 'route', '3 day', '5 day', '7 day', 'week'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || 'Goa';
        var days = extractDays(q) || 4;
        return buildItinerary(dest, days);
      }
    },

    // Budget
    budget: {
      patterns: ['budget', 'cost', 'money', 'spend', 'expensive', 'cheap', 'afford', 'price', 'rupee', 'how much', 'inr', '\u20b9'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || null;
        var people = ctx.trip ? ctx.trip.size : extractNumber(q) || 2;
        return buildBudgetResponse(dest, people, ctx.trip);
      }
    },

    // Packing
    packing: {
      patterns: ['pack', 'carry', 'luggage', 'bag', 'bring', 'checklist', 'essentials', 'items', 'clothes', 'gear'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || null;
        return buildPackingList(dest, ctx.trip);
      }
    },

    // Best time / season
    season: {
      patterns: ['best time', 'when to visit', 'season', 'weather', 'monsoon', 'summer', 'winter', 'month', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || null;
        return buildSeasonResponse(dest);
      }
    },

    // Food
    food: {
      patterns: ['food', 'eat', 'restaurant', 'cuisine', 'dish', 'local food', 'must try', 'street food', 'dining', 'taste'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || null;
        return buildFoodResponse(dest);
      }
    },

    // Transport / getting there
    transport: {
      patterns: ['flight', 'train', 'bus', 'transport', 'travel', 'reach', 'getting there', 'how to go', 'airport', 'drive', 'taxi', 'cab', 'auto'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || null;
        return buildTransportResponse(dest);
      }
    },

    // Stay / accommodation
    stay: {
      patterns: ['stay', 'hotel', 'hostel', 'airbnb', 'accommodation', 'resort', 'lodge', 'homestay', 'rent', 'book', 'oyo', 'property'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || null;
        var tier = ctx.trip ? ctx.trip.tier : 'comfort';
        return buildStayResponse(dest, tier);
      }
    },

    // Activities / things to do
    activities: {
      patterns: ['activity', 'activities', 'things to do', 'attractions', 'sight', 'explore', 'adventure', 'trek', 'hike', 'beach', 'temple', 'museum', 'fort'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || null;
        return buildActivitiesResponse(dest);
      }
    },

    // Safety
    safety: {
      patterns: ['safe', 'safety', 'danger', 'risk', 'solo', 'woman', 'women', 'secure', 'crime'],
      handler: function (q, ctx) {
        var dest = extractDestination(q) || (ctx.trip && ctx.trip.to) || 'India';
        return '<p>Safety tips for travelling in <b>' + esc(dest) + '</b>:</p><ul><li>Register at your hotel / hostel always</li><li>Use pre-paid taxis or apps like Ola/Uber at night</li><li>Keep digital + physical copies of all ID and tickets</li><li>Share your live location with someone you trust</li><li>Carry a small power bank and local SIM card</li><li>Trust your instincts — if something feels off, leave</li></ul><p>Solo travel across most of India is very doable with common-sense precautions.</p>';
      }
    },

    // Greeting
    greeting: {
      patterns: ['hello', 'hi', 'hey', 'namaste', 'good morning', 'good evening', 'sup', 'howdy', 'hola', 'greetings'],
      handler: function (q, ctx) {
        var name = (ctx.data.user && ctx.data.user.name) ? ctx.data.user.name.split(' ')[0] : 'traveller';
        var tripPart = ctx.trip ? ' I can see you\'re planning a trip to <b>' + esc(ctx.trip.to) + '</b>.' : '';
        return '<p>Hey ' + esc(name) + '! \u2708\ufe0f' + tripPart + ' What can I help you with today?</p><div class="msg-actions"><button class="msg-action-chip" data-ask="Suggest destinations for me">Destination ideas</button><button class="msg-action-chip" data-ask="Help me plan my trip itinerary">Build itinerary</button><button class="msg-action-chip" data-ask="What should I pack?">Packing list</button></div>';
      }
    },

    // Thanks
    thanks: {
      patterns: ['thank', 'thanks', 'great', 'awesome', 'perfect', 'helpful', 'amazing', 'wow', 'cool', 'nice'],
      handler: function () {
        var replies = [
          'Happy to help! \ud83c\udf0d Let me know if you have more questions about your trip.',
          'Glad that helped! Safe travels and don\'t forget to pack sunscreen \u2600\ufe0f',
          'Of course! Trip planning is my thing. Anything else you need?',
          'You\'re welcome! Ask me anything else about your destination or trip plan.'
        ];
        return '<p>' + replies[Math.floor(Math.random() * replies.length)] + '</p>';
      }
    },

    // Help / what can you do
    help: {
      patterns: ['help', 'what can you', 'what do you', 'features', 'commands', 'options', 'capabilities'],
      handler: function () {
        return '<p>Here\'s what I can help you with:</p><ul><li><b>Destination ideas</b> — suggest places based on your vibe</li><li><b>Itineraries</b> — day-by-day plans for any destination</li><li><b>Budget guide</b> — cost estimates per person</li><li><b>Packing lists</b> — tailored to your destination</li><li><b>Best time to visit</b> — seasonal travel advice</li><li><b>Food & activities</b> — local tips and must-dos</li><li><b>Stay & transport</b> — accommodation and travel options</li><li><b>Translator</b> — talk to locals in any Indian language</li></ul><p>Just type naturally and I\'ll figure it out!</p>';
      }
    }
  };

  /* ---------- Destination database (compact) ---------- */
  var DEST_DB = {
    goa: { name: 'Goa', state: 'Goa', budget: { backpacker: [1500, 3000], comfort: [3000, 6000], luxe: [7000, 15000] }, season: 'Nov–Feb', avoid: 'Jun–Sep (monsoon)', food: ['Prawn balchão', 'Fish curry rice', 'Bebinca dessert', 'Vindaloo', 'Feni cocktails'], stay: ['backpacker: Zostel Goa, Jungle Hostel', 'comfort: Lazy Dog, Casa Palacio', 'luxe: Taj Exotica, W Goa'], transport: 'Fly to Goa (GOI). Rent a scooter (\u20b9400/day) or use local buses. Taxi apps available.', activities: ['Calangute & Baga Beach', 'Dudhsagar Waterfalls', 'Old Goa Portuguese churches', 'Anjuna Flea Market', 'Watersports at Calangute', 'Sunset at Cabo de Rama'], itinerary: ['Beach & shacks at Baga', 'Old Goa churches & Dona Paula', 'North Goa: Anjuna & Vagator', 'Dudhsagar day trip', 'South Goa: Palolem & Agonda', 'Spice plantation tour'] },
    manali: { name: 'Manali', state: 'Himachal Pradesh', budget: { backpacker: [1200, 2500], comfort: [2500, 5000], luxe: [5000, 12000] }, season: 'Oct–Jun', avoid: 'Dec–Feb (heavy snow, roads may close)', food: ['Dham (local feast)', 'Trout fish', 'Siddu (steamed bread)', 'Thukpa noodle soup', 'Babru kachori'], stay: ['backpacker: Zostel Manali, Snow Valley Hostel', 'comfort: Hotel Manuallaya, Johnson\'s Hotel', 'luxe: Span Resort, Solang Valley Resort'], transport: 'Fly to Kullu-Manali (KUU) or bus from Delhi (overnight, 14 hrs). Taxis within Manali.', activities: ['Solang Valley snow & skiing', 'Rohtang Pass (requires permit)', 'Old Manali cafes & market', 'Hadimba Temple', 'Paragliding at Dobhi', 'Vashisht hot springs'], itinerary: ['Arrive, explore Old Manali', 'Hadimba Temple & Manu Temple', 'Solang Valley snow activities', 'Rohtang Pass (book permit)', 'Naggar Castle day trip', 'Vashisht hot springs & market'] },
    jaipur: { name: 'Jaipur', state: 'Rajasthan', budget: { backpacker: [800, 1800], comfort: [1800, 4000], luxe: [5000, 15000] }, season: 'Oct–Mar', avoid: 'May–Aug (extreme heat up to 45°C)', food: ['Dal baati churma', 'Laal maas', 'Kachori & jalebi', 'Ghewar sweet', 'Pyaaz kachori'], stay: ['backpacker: Moustache Jaipur, Zostel', 'comfort: Umaid Bhawan Heritage, Pearl Palace', 'luxe: Rambagh Palace, Taj Jai Mahal'], transport: 'Train from Delhi (4–5 hrs) or flight to Jaipur (JAI). Auto-rickshaw and rental bikes within city.', activities: ['Amber Fort (elephant ride optional)', 'Hawa Mahal', 'City Palace & museum', 'Jantar Mantar observatory', 'Johari Bazaar shopping', 'Nahargarh Fort sunset'], itinerary: ['Amber Fort morning, City Palace evening', 'Hawa Mahal, Jantar Mantar, Bazaar', 'Nahargarh Fort, Jal Mahal', 'Day trip to Pushkar', 'Shopping & Albert Hall Museum', 'Heritage village visit'] },
    munnar: { name: 'Munnar', state: 'Kerala', budget: { backpacker: [1000, 2000], comfort: [2500, 5000], luxe: [5000, 12000] }, season: 'Sep–May', avoid: 'Jun–Aug (heavy monsoon)', food: ['Kerala sadya (feast on banana leaf)', 'Appam with stew', 'Puttu & kadala curry', 'Tea estate fresh tea', 'Pepper chicken'], stay: ['backpacker: Mist Valley Hostel, Tranquil Home', 'comfort: Windermere Estate, Broad Bean Resort', 'luxe: Spice Tree, Tea Valley Resort'], transport: 'Fly to Cochin (COK), then 4-hour drive. Rent a jeep locally for hill exploring.', activities: ['Tea estate walks & factory tour', 'Eravikulam National Park (Nilgiri Tahr)', 'Mattupetty Dam boat ride', 'Attukal Waterfalls', 'Top Station viewpoint', 'Echo Point & Kundala Lake'], itinerary: ['Arrive, tea estate walk', 'Eravikulam National Park', 'Mattupetty Dam & Echo Point', 'Top Station & Rajamala', 'Attukal Waterfalls & spice garden', 'Leisure & departure'] },
    varanasi: { name: 'Varanasi', state: 'Uttar Pradesh', budget: { backpacker: [600, 1500], comfort: [1500, 3500], luxe: [4000, 10000] }, season: 'Oct–Mar', avoid: 'May–Jul (extreme heat, humidity)', food: ['Banarasi kachori sabzi', 'Tamatar chaat', 'Lassi', 'Baati chokha', 'Paan'], stay: ['backpacker: Stops Hostel, Moustache Varanasi', 'comfort: BrijRama Palace Heritage, Ganges View Hotel', 'luxe: Taj Hotel Ganges, Nadesar Palace'], transport: 'Train from Delhi (8–9 hrs) or flight to Varanasi (VNS). Cycle rickshaws for ghats area.', activities: ['Sunrise Ganga Aarti at Dasaswamedh Ghat', 'Boat ride on the Ganges', 'Kashi Vishwanath Temple', 'Sarnath (Buddha\'s first sermon site)', 'Silk weaving workshops', 'Twilight aarti ceremony'], itinerary: ['Evening: Dasaswamedh Ghat aarti', 'Sunrise boat ride, Kashi Vishwanath', 'Sarnath excursion', 'Old city lanes & silk shopping', 'Manikarnika Ghat & ghats walk', 'Sunrise photography & departure'] },
    ladakh: { name: 'Ladakh', state: 'J&K / Ladakh', budget: { backpacker: [1500, 3000], comfort: [3000, 7000], luxe: [7000, 20000] }, season: 'Jun–Sep', avoid: 'Nov–Apr (roads closed, extreme cold)', food: ['Thukpa (noodle soup)', 'Skyu (pasta stew)', 'Butter tea (gur gur chai)', 'Tingmo steamed bread', 'Chhurpe dry cheese'], stay: ['backpacker: Zostel Leh, Hunder Youth Hostel', 'comfort: Stok Palace Heritage, Grand Dragon Leh', 'luxe: The Chamba Camp, Zara Hotel'], transport: 'Fly to Leh (IXL) — only way in winter. Manali–Leh highway (Jun–Sep, 2 days). Acclimatise 2 days before activities.', activities: ['Pangong Tso Lake', 'Nubra Valley & sand dunes', 'Thiksey & Hemis Monasteries', 'Khardung La Pass (world\'s highest motorable road)', 'Rafting on Zanskar River', 'Star gazing at Hanle'], itinerary: ['Arrive Leh, acclimatise (no excursions)', 'Local monasteries: Shey, Thiksey, Hemis', 'Nubra Valley via Khardung La', 'Nubra Valley sand dunes & Diskit Monastery', 'Pangong Tso Lake', 'Return Leh, local market'] },
    rishikesh: { name: 'Rishikesh', state: 'Uttarakhand', budget: { backpacker: [700, 1500], comfort: [1500, 3500], luxe: [4000, 10000] }, season: 'Sep–Nov, Mar–May', avoid: 'Jul–Aug (rafting banned in heavy rains)', food: ['Aloo puri', 'Chole bhature', 'Thali at ashram cafes', 'Fresh fruit juices at Laxman Jhula', 'Rajma chawal'], stay: ['backpacker: Moustache Rishikesh, Tattva Hostel', 'comfort: Aloha on the Ganges, Divine Ganga Cottage', 'luxe: Atali Ganga, Taj Rishikesh Resort'], transport: 'Train to Haridwar (closest station, 25 km) then taxi. Direct buses from Delhi (6–7 hrs).', activities: ['White-water rafting on the Ganges', 'Bungee jumping & cliff jumping', 'Laxman Jhula & Ram Jhula bridges', 'Beatles Ashram (Maharishi Mahesh Yogi)', 'Yoga & meditation retreats', 'Neelkanth Mahadev Temple trek'], itinerary: ['Arrive, Laxman Jhula & evening aarti', 'White-water rafting (Grade 3–4)', 'Beatles Ashram & yoga class', 'Bungee jumping & adventure park', 'Neelkanth Mahadev Temple trek', 'Meditation retreat & departure'] },
    andaman: { name: 'Andaman Islands', state: 'Andaman & Nicobar', budget: { backpacker: [2000, 4000], comfort: [4000, 9000], luxe: [9000, 25000] }, season: 'Oct–May', avoid: 'Jun–Sep (monsoon, rough seas, ferries disrupted)', food: ['Fresh seafood: lobster, prawns, crab', 'Coconut-based curries', 'Grilled fish on the beach', 'Andamani coconut water', 'Homemade banana cakes'], stay: ['backpacker: Barefoot Scuba Resort, Nemo Hostel', 'comfort: Hotel Sentosa Port Blair, Sea Princess', 'luxe: Taj Exotica Resort Havelock, Barefoot Resort'], transport: 'Fly to Port Blair (IXZ). Inter-island ferries (book well ahead). Speed boats to Havelock & Neil Island.', activities: ['Radhanagar Beach (Asia\'s best beach)', 'Scuba diving & snorkelling', 'Cellular Jail & Light & Sound show', 'Kayaking through mangroves', 'Ross Island & North Bay', 'Neil Island cycling'], itinerary: ['Port Blair: Cellular Jail, water sports', 'Ferry to Havelock Island', 'Radhanagar Beach & snorkelling', 'Elephant Beach scuba diving', 'Neil Island day trip', 'Return Port Blair, Corbyn\'s Cove'] },
    coorg: { name: 'Coorg', state: 'Karnataka', budget: { backpacker: [1000, 2200], comfort: [2500, 5500], luxe: [5000, 15000] }, season: 'Oct–May', avoid: 'Jun–Sep (heavy Karnataka monsoon)', food: ['Pandi curry (pork)', 'Akki roti', 'Coorg honey & pepper', 'Kadambuttu dumplings', 'Filter coffee from estate'], stay: ['backpacker: Blue Ginger Hostel, Tranquil backpackers', 'comfort: Tamara Coorg, Orange County Resort', 'luxe: Windflower Prakruti, The Tamara Coorg'], transport: 'Fly to Mangalore (IXE) or Bangalore (BLR), then 3–4 hr drive. No railway; hire car/taxi.', activities: ['Abbey Falls & Iruppu Falls', 'Raja\'s Seat viewpoint', 'Coffee & spice plantation tours', 'Namdroling Monastery (Golden Temple)', 'Rafting on Barapole River', 'Dubare Elephant Camp'], itinerary: ['Arrive, coffee estate walk', 'Abbey Falls, Raja\'s Seat sunset', 'Dubare Elephant Camp morning', 'Namdroling Monastery, Nisargadhama', 'Rafting on Barapole River', 'Spice & coffee plantation tour'] },
    hampi: { name: 'Hampi', state: 'Karnataka', budget: { backpacker: [600, 1400], comfort: [1400, 3000], luxe: [3000, 7000] }, season: 'Oct–Feb', avoid: 'Mar–Jun (searing heat over 40°C)', food: ['Virupapur Gadde banana pancakes', 'Thali at local dhabas', 'Fresh fruit salads by boulders', 'Chai at sunrise ghat cafes', 'Goli bajji (Mangalorean snack)'], stay: ['backpacker: Mowgli Guest House, Shanth Guest House', 'comfort: Hampi\'s Boulders Resort, Kishkinda Heritage Resort', 'luxe: Evolve Back (Kamalapur)'], transport: 'Train to Hospet / Vijayanagara (2 km from Hampi). Fly to Hubli (HBX) + 2 hr taxi. Rent bicycles locally.', activities: ['Virupaksha Temple', 'Vittala Temple & Stone Chariot', 'Boulder hopping at Hampi Bazaar', 'Hemakuta Hill sunset', 'Lotus Mahal & Elephant Stables', 'Coracle ride on Tungabhadra River'], itinerary: ['Sunrise at Virupaksha, Hampi Bazaar', 'Vittala Temple & Stone Chariot', 'Royal Enclosure, Lotus Mahal', 'Hemakuta Hill sunset & bouldering', 'Coracle ride & Virupapur Gadde', 'Anegundi ruins day trip'] }
  };


  /* ---------- Extra destinations ---------- */
  function addDest(key, d) { DEST_DB[key] = d; }
  addDest('ooty', { name: 'Ooty', state: 'Tamil Nadu', budget: { backpacker: [900, 1800], comfort: [2200, 4500], luxe: [5000, 12000] }, season: 'Oct–Jun', avoid: 'Jul–Sep (heavy rain, landslides)', food: ['Homemade chocolates', 'Ooty varkey', 'Nilgiri tea', 'Badaga millet dishes', 'Hot bajjis at the lake'], stay: ['backpacker: Zostel Ooty, Backpackers Inn', 'comfort: Sterling Ooty, Fern Hill', 'luxe: Savoy (IHCL), Taj Savoy'], transport: 'Train from Chennai to Mettupalayam + Nilgiri Mountain Railway (UNESCO toy train). Fly to Coimbatore (CJB), then 3 hr drive.', activities: ['Nilgiri Mountain Railway ride', 'Ooty Lake boating', 'Botanical Gardens', 'Doddabetta Peak', 'Pykara Falls', 'Tea factory visit'], itinerary: ['Toy train & Ooty Lake', 'Botanical Gardens & Rose Garden', 'Doddabetta Peak & tea factory', 'Pykara Lake & Falls', 'Coonoor & Sim\'s Park', 'Leisure & chocolate shopping'] });
  addDest('pushkar', { name: 'Pushkar', state: 'Rajasthan', budget: { backpacker: [600, 1400], comfort: [1500, 3500], luxe: [4000, 10000] }, season: 'Oct–Mar', avoid: 'Apr–Jun (extreme heat)', food: ['Malpua', 'Dal baati churma', 'Rose-flavoured sweets', 'Rajasthani thali', 'Falafel at rooftop cafes'], stay: ['backpacker: Zostel Pushkar, Moustache Pushkar', 'comfort: Pushkar Palace, Hotel Pushkar Inn', 'luxe: Ananta Spa & Resort, Aaram Baagh'], transport: 'Nearest station is Ajmer (15 km); fly to Jaipur (JAI) + 2.5 hr drive. Autos and walking in town.', activities: ['Brahma Temple', 'Pushkar Lake ghats at sunset', 'Savitri Temple ropeway', 'Camel safari in the dunes', 'Pushkar Camel Fair (Nov)', 'Rooftop cafe hopping'], itinerary: ['Lake ghats & evening aarti', 'Brahma Temple & bazaar', 'Savitri Temple sunrise trek', 'Camel safari at sunset', 'Day trip to Ajmer Dargah', 'Leisure & shopping'] });
  addDest('darjeeling', { name: 'Darjeeling', state: 'West Bengal', budget: { backpacker: [900, 1800], comfort: [2200, 4500], luxe: [5000, 12000] }, season: 'Mar–May, Oct–Nov', avoid: 'Jun–Sep (monsoon, landslides)', food: ['Darjeeling first-flush tea', 'Momos & thukpa', 'Sel roti', 'Churpi (yak cheese) soup', 'Bakery cakes at Glenary\'s'], stay: ['backpacker: Zostel Darjeeling, Hostel Wanderers', 'comfort: Mayfair Darjeeling, Windamere Hotel', 'luxe: Elgin Mount Pandim, Mayfair Spa Resort'], transport: 'Train to New Jalpaiguri (NJP) or fly to Bagdogra (IXB), then 3 hr shared jeep. Toy train for the Ghum stretch.', activities: ['Sunrise at Tiger Hill (Kanchenjunga view)', 'Darjeeling Himalayan Railway', 'Batasia Loop', 'Happy Valley Tea Estate', 'Himalayan Mountaineering Institute', 'Peace Pagoda'], itinerary: ['Arrive, Mall Road & Chowrasta', 'Tiger Hill sunrise, Ghum Monastery', 'Toy train & Batasia Loop', 'Tea estate tour', 'Zoo & Mountaineering Institute', 'Day trip to Kalimpong'] });
  addDest('kutch', { name: 'Rann of Kutch', state: 'Gujarat', budget: { backpacker: [1000, 2200], comfort: [2500, 5500], luxe: [6000, 14000] }, season: 'Nov–Feb (Rann Utsav)', avoid: 'Jun–Sep (flooded Rann, humid)', food: ['Kutchi dabeli', 'Khichdi with kadhi', 'Bajra rotla with ghee', 'Gujarati thali', 'Mawa kulfi'], stay: ['backpacker: Dhordo tent cluster, Hodka homestays', 'comfort: Rann Utsav Tent City, Shivir Resort', 'luxe: Regal Tent City, Rann Riders'], transport: 'Fly to Bhuj (BHJ) or train to Bhuj, then 80 km to Dhordo. Border-area permit needed for White Rann (apply online).', activities: ['White Rann full-moon walk', 'Kalo Dungar (Black Hill) viewpoint', 'Handicraft villages (Hodka, Nirona)', 'Bhuj Aina Mahal & Prag Mahal', 'Camel cart rides', 'Folk music & dance evenings'], itinerary: ['Arrive Bhuj, Aina Mahal', 'Craft villages: Nirona & Hodka', 'Kalo Dungar & Dhordo', 'White Rann at sunrise/moonlight', 'Mandvi Beach', 'Return via Bhuj'] });
  addDest('spiti', { name: 'Spiti Valley', state: 'Himachal Pradesh', budget: { backpacker: [1200, 2500], comfort: [2500, 5500], luxe: [5500, 12000] }, season: 'May–Oct', avoid: 'Nov–Apr (heavy snow, roads closed)', food: ['Thukpa', 'Tsampa', 'Butter tea', 'Momos', 'Seabuckthorn juice'], stay: ['backpacker: Zostel Kaza, homestays in Langza', 'comfort: Spiti Heritage Homestay, Deyzor Hotel', 'luxe: Banjara Camp Spiti, Serai Spiti'], transport: 'Manali–Kaza via Kunzum Pass (open ~Jun–Oct) or Shimla–Kinnaur route. Hire a Tempo Traveller/SUV; carry cash and fill fuel in Kaza.', activities: ['Key Monastery', 'Chandratal Lake camping', 'Kibber & Hikkim (highest post office)', 'Langza fossil village', 'Pin Valley National Park', 'Dhankar Monastery'], itinerary: ['Reach Kaza, acclimatise', 'Key, Kibber & Chicham bridge', 'Langza, Hikkim & Komic', 'Dhankar & Pin Valley', 'Kunzum Pass to Chandratal', 'Return via Manali'] });
  addDest('kerala', { name: 'Kerala Backwaters', state: 'Kerala', budget: { backpacker: [1200, 2500], comfort: [2800, 6000], luxe: [6000, 18000] }, season: 'Oct–Mar', avoid: 'Jun–Aug (heavy monsoon)', food: ['Karimeen pollichathu', 'Appam & stew', 'Kerala sadya', 'Toddy-shop curries', 'Banana chips & halwa'], stay: ['backpacker: Zostel Alleppey, Bamboo homestays', 'comfort: Houseboat (shared), Lake Palace Resort', 'luxe: Kumarakom Lake Resort, private premium houseboat'], transport: 'Fly to Cochin (COK) or train to Alappuzha/Kottayam. Backwater ferries are very cheap; book houseboats ahead.', activities: ['Overnight houseboat cruise', 'Alleppey canal village canoe', 'Kumarakom bird sanctuary', 'Marari Beach', 'Kathakali performance in Kochi', 'Fort Kochi Chinese fishing nets'], itinerary: ['Arrive Kochi, Fort Kochi walk', 'Drive to Alleppey, houseboat check-in', 'Backwater cruise & village stop', 'Kumarakom sanctuary', 'Marari Beach day', 'Kathakali show & departure'] });
  addDest('mysore', { name: 'Mysuru', state: 'Karnataka', budget: { backpacker: [700, 1500], comfort: [1600, 3500], luxe: [4000, 10000] }, season: 'Oct–Mar (Dasara in Sep–Oct)', avoid: 'Apr–May (hot)', food: ['Mysore pak', 'Mysore masala dosa', 'Bisi bele bath', 'Filter coffee', 'Chiroti'], stay: ['backpacker: Zostel Mysore, Hotel Maurya Residency', 'comfort: Royal Orchid Metropole, Radisson Blu', 'luxe: Lalitha Mahal Palace, Radisson Blu Plaza'], transport: 'Train from Bengaluru/Chennai (Shatabdi ~2.5 hr from Bengaluru). Autos and walking; city is very compact.', activities: ['Mysore Palace (Sunday evening lights)', 'Chamundi Hill', 'Brindavan Gardens', 'Devaraja Market', 'St. Philomena\'s Church', 'Srirangapatna day trip'], itinerary: ['Mysore Palace & Devaraja Market', 'Chamundi Hill & Jaganmohan Palace', 'Brindavan Gardens & KRS Dam', 'Srirangapatna & Ranganathittu birds', 'Somanathapura temple', 'Silk shopping & departure'] });
  addDest('lakshadweep', { name: 'Lakshadweep', state: 'Lakshadweep', budget: { backpacker: [3000, 5500], comfort: [5500, 10000], luxe: [10000, 22000] }, season: 'Oct–May', avoid: 'Jun–Sep (monsoon, ships suspended)', food: ['Fresh tuna curry', 'Coconut-based dishes', 'Octopus fry', 'Lakshadweep halwa', 'Tender coconut'], stay: ['backpacker: Govt. guesthouses (Agatti)', 'comfort: SPORTS resorts at Kadmat/Kavaratti', 'luxe: Agatti Island Beach Resort, Bangaram Island Resort'], transport: 'Flights from Kochi to Agatti (limited). Entry permit required for non-residents, so book early via authorised operators.', activities: ['Scuba diving & snorkelling', 'Glass-bottom boat rides', 'Kayaking in lagoons', 'Kadmat Island beaches', 'Kavaratti Marine Aquarium', 'Sandbank picnics'], itinerary: ['Fly Kochi to Agatti, lagoon beach', 'Snorkelling & glass-bottom boat', 'Boat to Bangaram/Kadmat', 'Scuba or kayaking', 'Kavaratti island tour', 'Return flight'] });
  addDest('sikkim', { name: 'Sikkim', state: 'Sikkim', budget: { backpacker: [1000, 2200], comfort: [2500, 5500], luxe: [5500, 13000] }, season: 'Mar–Jun, Sep–Nov', avoid: 'Jul–Aug (monsoon, landslides)', food: ['Momos & thukpa', 'Gundruk soup', 'Phagshapa (pork)', 'Sael roti', 'Chhurpi'], stay: ['backpacker: Zostel Gangtok, Pelling homestays', 'comfort: Mayfair Gangtok, Summit Newa Regency', 'luxe: Elgin Nor-Khill, Mayfair Spa Resort'], transport: 'Fly to Bagdogra (IXB) or NJP station, then 4–5 hr shared jeep to Gangtok. Inner Line/Protected Area Permit needed for Nathula & North Sikkim.', activities: ['Tsomgo (Changu) Lake & Nathula Pass', 'Rumtek Monastery', 'MG Marg, Gangtok', 'Yumthang Valley (North Sikkim)', 'Pelling & Kanchenjunga views', 'Ravangla Buddha Park'], itinerary: ['Arrive Gangtok, MG Marg', 'Tsomgo Lake & Baba Mandir', 'Rumtek Monastery & Enchey', 'Drive to Pelling', 'Pemayangtse Monastery & Skywalk', 'Ravangla & departure'] });

  // Extra places with no CSS art fall back to a generic visual
  addDest('udaipur', { name: 'Udaipur', state: 'Rajasthan', budget: { backpacker: [800, 1800], comfort: [2000, 4500], luxe: [6000, 18000] }, season: 'Oct–Mar', avoid: 'Apr–Jun (extreme heat)', food: ['Dal baati churma', 'Laal maas', 'Gatte ki sabzi', 'Mawa kachori', 'Lake-view rooftop thali'], stay: ['backpacker: Zostel Udaipur, Moustache Udaipur', 'comfort: Jagat Niwas Palace, Hotel Lake Pichola', 'luxe: Taj Lake Palace, The Oberoi Udaivilas'], transport: 'Fly to Udaipur (UDR) or train from Delhi/Jaipur/Ahmedabad. Autos and walking in the old city.', activities: ['City Palace', 'Lake Pichola boat ride', 'Jag Mandir', 'Saheliyon ki Bari', 'Sajjangarh (Monsoon Palace) sunset', 'Bagore ki Haveli dance show'], itinerary: ['City Palace & Lake Pichola sunset', 'Jagdish Temple & old city', 'Sajjangarh & Fateh Sagar', 'Day trip to Kumbhalgarh', 'Ranakpur Jain temples', 'Shilpgram craft village'] });
  addDest('pondicherry', { name: 'Pondicherry', state: 'Puducherry', budget: { backpacker: [1000, 2200], comfort: [2500, 5000], luxe: [5500, 13000] }, season: 'Oct–Mar', avoid: 'Apr–Jun (hot & humid)', food: ['Creole seafood', 'French bakery croissants', 'Crepes & cafes', 'Tamil meals', 'Filter coffee'], stay: ['backpacker: Zostel Pondicherry, Dreamcatcher', 'comfort: Villa Shanti, Le Dupleix', 'luxe: The Promenade, Palais de Mahe'], transport: 'Bus/taxi from Chennai (3 hr via ECR). Nearest station Villupuram; rent bikes or cycles in White Town.', activities: ['White Town French Quarter walk', 'Promenade Beach sunrise', 'Auroville & Matrimandir', 'Paradise Beach boat', 'Scuba at Temple Reef', 'Sri Aurobindo Ashram'], itinerary: ['White Town & Promenade', 'Auroville & Matrimandir', 'Paradise Beach & Serenity Beach', 'Scuba diving / surfing', 'Cafe & boutique crawl', 'Day trip to Chidambaram'] });
  addDest('kodaikanal', { name: 'Kodaikanal', state: 'Tamil Nadu', budget: { backpacker: [900, 1800], comfort: [2200, 4500], luxe: [5000, 11000] }, season: 'Sep–Jun', avoid: 'Nov–Dec (heavy rain/mist)', food: ['Homemade chocolates', 'Hot momos at the lake', 'Plum cake', 'South Indian meals', 'Fresh hill fruit'], stay: ['backpacker: Zostel Kodaikanal, Hostel Wanderers', 'comfort: Carlton Hotel, Villa Retreat', 'luxe: The Carlton, Kodai Resort'], transport: 'Train to Kodai Road (80 km) or Madurai (120 km); then taxi/bus uphill. Bus from Chennai/Bengaluru.', activities: ['Kodai Lake boating & cycling', 'Pillar Rocks', 'Coaker\'s Walk', 'Bryant Park', 'Berijam Lake', 'Guna Caves'], itinerary: ['Arrive, Kodai Lake', 'Coaker\'s Walk & Pillar Rocks', 'Berijam Lake (permit)', 'Guna Caves & Pine Forest', 'Silver Cascade & Bryant Park', 'Leisure & chocolate shopping'] });
  addDest('gokarna', { name: 'Gokarna', state: 'Karnataka', budget: { backpacker: [800, 1800], comfort: [2000, 4000], luxe: [4500, 10000] }, season: 'Oct–Mar', avoid: 'Jun–Sep (monsoon, beaches closed)', food: ['Fresh seafood', 'Kane fry', 'Neer dosa', 'Banana pancakes at beach shacks', 'Fresh coconut water'], stay: ['backpacker: Zostel Gokarna, Namaste Cafe huts', 'comfort: SwaSwara, Mantra Sea View', 'luxe: SwaSwara by CGH Earth'], transport: 'Train to Gokarna Road (10 km) on the Konkan line. Fly to Goa (GOI) + 3.5 hr drive. Scooters for rent.', activities: ['Om Beach & Kudle Beach', 'Beach trek: Kudle to Paradise Beach', 'Mahabaleshwar Temple', 'Half Moon Beach', 'Water sports at Om Beach', 'Yana Rocks trek'], itinerary: ['Mahabaleshwar Temple & Gokarna beach', 'Kudle Beach & Om Beach', 'Beach-hopping trek to Paradise', 'Water sports & Half Moon Beach', 'Yana Caves excursion', 'Sunrise yoga & departure'] });
  addDest('mahabalipuram', { name: 'Mahabalipuram', state: 'Tamil Nadu', budget: { backpacker: [700, 1500], comfort: [1800, 3800], luxe: [4500, 11000] }, season: 'Nov–Feb', avoid: 'Apr–Jun (hot)', food: ['Fresh seafood at beach shacks', 'Pongal & vada', 'Filter coffee', 'Fish curry meals', 'Tender coconut'], stay: ['backpacker: Zostel Mahabalipuram, Ocean View Dorms', 'comfort: Radisson Blu Temple Bay, Sea Breeze', 'luxe: Taj Fisherman\'s Cove, Grand Chola'], transport: '1.5 hr by road from Chennai (ECR); frequent buses. Rent bikes locally.', activities: ['Shore Temple (UNESCO)', 'Pancha Rathas', 'Krishna\'s Butterball', 'Arjuna\'s Penance relief', 'Surfing at Covelong', 'Sculpture workshops'], itinerary: ['Shore Temple & Beach', 'Pancha Rathas & Arjuna\'s Penance', 'Surf lesson at Covelong', 'Crocodile Bank & Dakshinachitra', 'Tiger Cave & lighthouse', 'Sculpture street & departure'] });
  addDest('shimla', { name: 'Shimla', state: 'Himachal Pradesh', budget: { backpacker: [1000, 2000], comfort: [2200, 4800], luxe: [5000, 12000] }, season: 'Mar–Jun, Dec–Jan (snow)', avoid: 'Jul–Aug (monsoon)', food: ['Siddu', 'Chana madra', 'Himachali dham', 'Chaat on the Mall', 'Apple juice'], stay: ['backpacker: Zostel Shimla, The Hosteller', 'comfort: Hotel Combermere, Chail Palace Hotel', 'luxe: Wildflower Hall (Oberoi), Radisson Shimla'], transport: 'Kalka–Shimla toy train (UNESCO) from Chandigarh/Delhi. Fly to Chandigarh (IXC) + 3 hr drive.', activities: ['Kalka–Shimla toy train', 'The Ridge & Mall Road', 'Jakhoo Temple', 'Kufri snow & adventure', 'Christ Church', 'Mashobra & Naldehra'], itinerary: ['Toy train & Mall Road', 'Jakhoo Temple & Christ Church', 'Kufri & Fagu', 'Chail day trip', 'Naldehra golf & Mashobra', 'Leisure & departure'] });
  addDest('meghalaya', { name: 'Meghalaya', state: 'Meghalaya', budget: { backpacker: [1000, 2200], comfort: [2500, 5000], luxe: [5500, 12000] }, season: 'Oct–May', avoid: 'Jun–Sep (very heavy rain)', food: ['Jadoh (rice & meat)', 'Dohneiiong (pork)', 'Tungrymbai', 'Smoked bamboo-shoot dishes', 'Pineapple & oranges'], stay: ['backpacker: Zostel Shillong, Cherrapunji homestays', 'comfort: Ri Kynjai, Cherrapunjee Holiday Resort', 'luxe: Ri Kynjai Serenity by the Lake'], transport: 'Fly to Guwahati (GAU) then 3 hr drive to Shillong. Hire a local cab for Cherrapunji and Dawki.', activities: ['Living Root Bridges (Nongriat)', 'Dawki river boating (Umngot)', 'Nohkalikai & Seven Sisters Falls', 'Mawlynnong (cleanest village)', 'Shillong Peak & Ward\'s Lake', 'Krem Mawmluh caves'], itinerary: ['Arrive Shillong, Ward\'s Lake', 'Cherrapunji falls & caves', 'Nongriat double-decker root bridge trek', 'Mawlynnong & Dawki', 'Elephant Falls & Shillong Peak', 'Guwahati & departure'] });
  addDest('kasol', { name: 'Kasol', state: 'Himachal Pradesh', budget: { backpacker: [800, 1800], comfort: [1800, 3800], luxe: [4000, 9000] }, season: 'Mar–Jun, Sep–Nov', avoid: 'Jul–Aug (monsoon)', food: ['Israeli shakshuka', 'Trout fish', 'Siddu', 'Wood-fired pizza', 'Apple pie'], stay: ['backpacker: Zostel Kasol, Parvati Riverside Hostels', 'comfort: Parvati Kuteer, The Himalayan Village', 'luxe: Camp Kasol, Parvati Valley Retreat'], transport: 'Fly to Bhuntar (KUU) or overnight bus Delhi–Bhuntar, then local bus/taxi (30 km). Walk around the village.', activities: ['Kheerganga trek', 'Chalal riverside walk', 'Manikaran hot springs & gurudwara', 'Tosh & Malana villages', 'Riverside camping', 'Cafe hopping'], itinerary: ['Arrive, Parvati riverside walk', 'Chalal village hike', 'Manikaran Sahib', 'Kheerganga trek (overnight)', 'Tosh village', 'Leisure & departure'] });

  function findDest(q) {
    var ql = q.toLowerCase();
    var found = null;
    Object.keys(DEST_DB).forEach(function (k) {
      if (ql.indexOf(k) > -1 || ql.indexOf(DEST_DB[k].name.toLowerCase()) > -1) {
        found = DEST_DB[k];
      }
    });
    return found;
  }

  function extractDestination(q) {
    var d = findDest(q);
    return d ? d.name : null;
  }

  function extractDays(q) {
    var m = q.match(/(\d+)\s*(?:day|night|d\b)/i);
    return m ? parseInt(m[1], 10) : null;
  }

  function extractNumber(q) {
    var m = q.match(/(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  }

  var DEST_META = {
    'Goa': { why: 'Perfect beach destination with vibrant nightlife and Portuguese heritage', tags: ['beach', 'food', 'chill', 'nightlife'] },
    'Manali': { why: 'Snow-capped mountains, adventure sports and stunning Himalayan scenery', tags: ['mountains', 'adventure', 'nature', 'snow'] },
    'Jaipur': { why: 'The Pink City: royal forts, palaces and incredible Rajasthani cuisine', tags: ['heritage', 'food', 'culture'] },
    'Coorg': { why: 'Misty coffee estates, waterfalls and cool Karnataka hill-station air', tags: ['nature', 'chill', 'food'] },
    'Rishikesh': { why: 'Yoga capital + thrilling white-water rafting on the holy Ganges', tags: ['adventure', 'spiritual', 'nature'] },
    'Hampi': { why: 'UNESCO heritage boulderscape with stunning Vijayanagara ruins', tags: ['heritage', 'adventure', 'history'] },
    'Ladakh': { why: 'Other-worldly landscapes, high-altitude lakes and Buddhist monasteries', tags: ['mountains', 'adventure', 'nature', 'snow', 'spiritual'] },
    'Andaman Islands': { why: 'Turquoise waters, pristine beaches and world-class diving', tags: ['beach', 'adventure', 'nature'] },
    'Munnar': { why: 'Rolling tea estates, misty valleys and rare Nilgiri Tahr wildlife', tags: ['nature', 'chill', 'mountains'] },
    'Varanasi': { why: 'Spiritual soul of India: ancient ghats, dawn boat rides and aarti', tags: ['spiritual', 'heritage', 'food'] },
    'Ooty': { why: 'Toy train rides, lakes and rolling Nilgiri tea hills', tags: ['nature', 'chill', 'mountains'] },
    'Pushkar': { why: 'Sacred lake town with camel safaris, ghats and laid-back rooftop cafes', tags: ['spiritual', 'heritage', 'chill', 'culture'] },
    'Darjeeling': { why: 'Tea gardens, toy trains and sunrise views of Kanchenjunga', tags: ['mountains', 'nature', 'chill', 'food'] },
    'Rann of Kutch': { why: 'Endless white salt desert glowing under the full moon, with rich craft villages', tags: ['nature', 'culture', 'heritage', 'adventure'] },
    'Spiti Valley': { why: 'Remote cold desert, ancient monasteries and star-filled skies', tags: ['mountains', 'adventure', 'nature', 'spiritual', 'snow'] },
    'Kerala Backwaters': { why: 'Houseboat cruises through palm-fringed canals and village life', tags: ['chill', 'nature', 'food', 'beach'] },
    'Mysuru': { why: 'Royal palace city with markets, gardens and the famous Dasara festival', tags: ['heritage', 'food', 'culture'] },
    'Lakshadweep': { why: 'Coral lagoons, glass-clear water and some of India\'s best snorkelling', tags: ['beach', 'adventure', 'nature', 'chill'] },
    'Sikkim': { why: 'Monasteries, alpine lakes and Himalayan valleys with Kanchenjunga views', tags: ['mountains', 'nature', 'spiritual', 'adventure', 'snow'] },
    'Udaipur': { why: 'City of Lakes: palaces reflected in water and romantic sunsets', tags: ['heritage', 'culture', 'food', 'chill'] },
    'Pondicherry': { why: 'French-quarter streets, seaside cafes and the Auroville experience', tags: ['beach', 'chill', 'food', 'spiritual', 'culture'] },
    'Kodaikanal': { why: 'Misty lake town with pine forests, viewpoints and cool weather', tags: ['mountains', 'nature', 'chill'] },
    'Gokarna': { why: 'Laid-back beach town with hidden coves and a sacred temple', tags: ['beach', 'chill', 'spiritual', 'adventure'] },
    'Mahabalipuram': { why: 'UNESCO shore temples, surf and seafood by the Bay of Bengal', tags: ['heritage', 'beach', 'culture', 'history'] },
    'Shimla': { why: 'Colonial hill station with a toy train, snow in winter and easy escapes', tags: ['mountains', 'snow', 'chill', 'heritage'] },
    'Meghalaya': { why: 'Living root bridges, crystal rivers and the wettest hills in India', tags: ['nature', 'adventure', 'mountains', 'culture'] },
    'Kasol': { why: 'Riverside village in the Parvati Valley with treks and cafe culture', tags: ['mountains', 'adventure', 'chill', 'nature'] }
  };

  var MOOD_ALIASES = { mountain: 'mountains', beaches: 'beach', foodie: 'food', relax: 'chill', relaxed: 'chill', slow: 'chill', temples: 'spiritual', history: 'heritage', cold: 'snow', trek: 'adventure', trekking: 'adventure', forest: 'nature', wildlife: 'nature' };

  function pickDestinations(q, limit) {
    var ql = (q || '').toLowerCase();
    var tokens = ql.split(/[^a-z]+/).filter(Boolean).map(function (t) { return MOOD_ALIASES[t] || t; });
    var wantsBudget = tokens.indexOf('budget') > -1;
    var cheap = ['Hampi', 'Varanasi', 'Jaipur', 'Pushkar', 'Kasol', 'Mahabalipuram', 'Mysuru', 'Gokarna'];

    var scored = Object.keys(DEST_META).map(function (name) {
      var meta = DEST_META[name];
      var s = 0;
      meta.tags.forEach(function (tag, i) {
        if (tokens.indexOf(tag) > -1) s += (i === 0 ? 4 : 3);
      });
      if (tokens.indexOf(name.toLowerCase()) > -1) s += 2;
      if (wantsBudget && cheap.indexOf(name) > -1) s += 2;
      s += Math.random() * 1.2; // shuffle so repeat searches show variety
      return { d: { name: name, why: meta.why }, s: s };
    });
    scored.sort(function (a, b) { return b.s - a.s; });
    return scored.slice(0, limit || 4).map(function (x) { return x.d; });
  }


  // Shared recommendation interface.
  window.TripSync = window.TripSync || {};
  window.TripSync.recommendDestinations = function (query, tier, limit) {
    tier = ['backpacker', 'comfort', 'luxe'].indexOf(tier) > -1 ? tier : 'comfort';
    return pickDestinations(query || '', limit || 8).map(function (item) {
      var key = Object.keys(DEST_DB).filter(function (k) {
        return DEST_DB[k].name === item.name;
      })[0];
      var d = key ? DEST_DB[key] : null;
      if (!d) return null;
      var tags = (DEST_META[d.name] ? DEST_META[d.name].tags : []).slice(0, 3).map(function (t) { return t.charAt(0).toUpperCase() + t.slice(1); });
      var range = d.budget[tier];
      return {
        name: d.name,
        state: d.state,
        why: item.why,
        tags: tags,
        season: d.season,
        avoid: d.avoid,
        budget: range,
        activities: d.activities.slice(0, 4),
        food: d.food.slice(0, 3),
        stay: d.stay.filter(function (s) { return s.indexOf(tier + ':') === 0; })[0] || '',
        transport: d.transport,
        itinerary: d.itinerary.slice(0, 4)
      };
    }).filter(Boolean);
  };

  function buildItinerary(dest, days) {
    var d = findDest(dest.toLowerCase());
    if (!d) {
      return '<p>Here\'s a sample <b>' + days + '-day itinerary</b> for <b>' + esc(dest) + '</b>:</p><ul><li><b>Day 1:</b> Arrive, check in & explore nearby area</li><li><b>Day 2:</b> Main attractions & local sightseeing</li><li><b>Day 3:</b> Day trip or adventure activity</li><li><b>Day ' + (days > 3 ? '4' : days) + ':</b> Local markets, food & leisure</li>' + (days > 4 ? '<li><b>Day 5+:</b> Off-the-beaten-path exploration</li>' : '') + '</ul><p>Want a more specific plan? Tell me your interests (beach, heritage, adventure, food) and I\'ll refine it!</p>';
    }
    var acts = d.itinerary.slice(0, Math.min(days, d.itinerary.length));
    var extra = [];
    for (var i = acts.length; i < days; i++) {
      extra.push('Explore local areas & markets');
    }
    var items = acts.concat(extra);
    return '<p>Here\'s your <b>' + days + '-day ' + esc(d.name) + '</b> itinerary:</p><ul>' +
      items.map(function (a, i) { return '<li><b>Day ' + (i + 1) + ':</b> ' + esc(a) + '</li>'; }).join('') +
      '</ul><p><b>Tip:</b> Best season is ' + esc(d.season) + '. ' + (d.avoid ? 'Avoid ' + esc(d.avoid) + '.' : '') + '</p>' +
      '<div class="msg-actions"><button class="msg-action-chip" data-ask="Budget for ' + days + ' days in ' + d.name + '">Cost estimate</button><button class="msg-action-chip" data-ask="Best hotels in ' + d.name + '">Where to stay</button><button class="msg-action-chip" data-ask="What to pack for ' + d.name + '">Packing list</button></div>';
  }

  function buildBudgetResponse(dest, people, trip) {
    var d = dest ? findDest(dest.toLowerCase()) : null;
    var tier = trip ? trip.tier : 'comfort';
    if (!d) {
      var budgets = {
        backpacker: [800, 2000], comfort: [2000, 5000], luxe: [5000, 15000]
      };
      var b = budgets[tier] || budgets.comfort;
      return '<p>Rough daily budget guide per person in India:</p><ul><li><b>Backpacker:</b> ' + money(800) + '–' + money(2000) + '/day (hostels, local food, buses)</li><li><b>Comfort:</b> ' + money(2000) + '–' + money(5000) + '/day (3-star hotels, mid-range dining)</li><li><b>Luxe:</b> ' + money(5000) + '–' + money(15000) + '+ /day (heritage hotels, fine dining)</li></ul><p>Tell me a specific destination for a detailed breakdown!</p>';
    }
    var budget = d.budget[tier] || d.budget.comfort;
    var days = trip ? (trip.start && trip.end ? Math.round((new Date(trip.end) - new Date(trip.start)) / 864e5) + 1 : 5) : 5;
    var perPersonMin = budget[0] * days;
    var perPersonMax = budget[1] * days;
    var totalMin = perPersonMin * people;
    var totalMax = perPersonMax * people;
    return '<p>Budget estimate for <b>' + esc(d.name) + '</b> (' + esc(tier) + ' style, ' + days + ' days):</p>' +
      '<ul><li><b>Per person:</b> ' + money(perPersonMin) + '–' + money(perPersonMax) + '</li>' +
      '<li><b>' + people + ' people total:</b> ' + money(totalMin) + '–' + money(totalMax) + '</li>' +
      '<li><b>Daily spend:</b> ' + money(budget[0]) + '–' + money(budget[1]) + '/person</li>' +
      '<li><b>Stay:</b> ' + (d.stay[tier === 'backpacker' ? 0 : tier === 'luxe' ? 2 : 1]).split(': ')[1] + '</li>' +
      '</ul><p><b>Tip:</b> Book accommodation in advance during peak season (' + esc(d.season) + ') to save up to 30%.</p>' +
      '<div class="msg-actions"><button class="msg-action-chip" data-ask="Itinerary for ' + d.name + '">Plan itinerary</button><button class="msg-action-chip" data-ask="Best food in ' + d.name + '">Local food guide</button></div>';
  }

  function buildPackingList(dest, trip) {
    var d = dest ? findDest(dest.toLowerCase()) : null;
    var basics = ['Government-issued ID (Aadhaar / Passport)', 'Cash + cards (ATMs can be scarce in hills)', 'Phone charger + power bank', 'First-aid kit & personal medications', 'Reusable water bottle'];
    var extras = [];
    if (d) {
      var dk = Object.keys(DEST_DB).find(function (k) { return DEST_DB[k] === d; }) || '';
      if (['manali', 'ladakh', 'darjeeling', 'coorg'].indexOf(dk) > -1 || dk.indexOf('hill') > -1) {
        extras = ['Heavy winter jacket & thermals', 'Waterproof trekking boots', 'Woollen hat, gloves & scarf', 'High SPF sunscreen (UV is intense at altitude)', 'Altitude sickness pills (Diamox — consult doctor)'];
      } else if (['goa', 'andaman', 'munnar'].indexOf(dk) > -1) {
        extras = ['Swimwear & quick-dry towel', 'High SPF waterproof sunscreen', 'Waterproof sandals / flip-flops', 'Insect repellent', 'Lightweight cotton clothes'];
      } else if (['jaipur', 'varanasi', 'hampi'].indexOf(dk) > -1) {
        extras = ['Comfortable walking shoes', 'Modest clothing (temples & heritage sites)', 'Sun hat & UV sunglasses', 'Hand sanitiser & wet wipes', 'Lightweight cotton kurta / scarf'];
      } else {
        extras = ['Light rain jacket', 'Comfortable walking shoes', 'Sun hat & sunglasses', 'Insect repellent'];
      }
    } else {
      extras = ['Comfortable walking shoes', 'Weather-appropriate clothing', 'Sun protection (hat, sunscreen)', 'Insect repellent'];
    }
    var destName = d ? d.name : (dest || 'your trip');
    return '<p>Packing list for <b>' + esc(destName) + '</b>:</p><ul>' +
      basics.concat(extras).map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') +
      '</ul><p>Remember to check weather forecasts 3–4 days before departure!</p>';
  }

  function buildSeasonResponse(dest) {
    var d = dest ? findDest(dest.toLowerCase()) : null;
    if (!d) {
      return '<p>General best times to visit popular Indian destinations:</p><ul><li><b>Goa, Rajasthan:</b> Nov–Feb (dry, pleasant)</li><li><b>Himalayas (Manali, Leh):</b> May–Sep (roads open)</li><li><b>Kerala, Coorg:</b> Sep–Mar (post-monsoon green)</li><li><b>Andaman Islands:</b> Oct–May (calm seas)</li></ul><p>Tell me a specific destination for detailed advice!</p>';
    }
    return '<p>Best time to visit <b>' + esc(d.name) + '</b>:</p>' +
      '<ul><li><b>Peak season:</b> ' + esc(d.season) + ' — best weather, most activities open</li>' +
      (d.avoid ? '<li><b>Avoid:</b> ' + esc(d.avoid) + '</li>' : '') +
      '<li><b>Shoulder season:</b> Usually 2–4 weeks before/after peak — lower prices, fewer crowds</li>' +
      '<li><b>Budget tip:</b> Shoulder season can save 20–40% on accommodation</li></ul>' +
      '<div class="msg-actions"><button class="msg-action-chip" data-ask="Itinerary for ' + d.name + '">Plan itinerary</button><button class="msg-action-chip" data-ask="Budget for ' + d.name + '">Cost estimate</button></div>';
  }

  function buildFoodResponse(dest) {
    var d = dest ? findDest(dest.toLowerCase()) : null;
    if (!d) {
      return '<p>India\'s food is as diverse as its destinations!</p><ul><li><b>North India:</b> Dal makhani, butter chicken, paratha, lassi</li><li><b>South India:</b> Dosa, idli, sambar, biryani, filter coffee</li><li><b>West India:</b> Vada pav, seafood, dhokla, gujrati thali</li><li><b>East India:</b> Roshogolla, maacher jhol, momos, Manipuri food</li></ul><p>Tell me your destination for a local food guide!</p>';
    }
    return '<p>Must-try food in <b>' + esc(d.name) + '</b>:</p><ul>' +
      d.food.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') +
      '</ul><p><b>Pro tip:</b> Ask locals or hotel staff for the best dhabas — they always know hidden gems!</p>';
  }

  function buildTransportResponse(dest) {
    var d = dest ? findDest(dest.toLowerCase()) : null;
    if (!d) {
      return '<p>Getting around India — your main options:</p><ul><li><b>Flights:</b> IndiGo, Air India, SpiceJet — fast but check excess baggage fees</li><li><b>Trains:</b> IRCTC — most scenic and cost-effective for medium distances</li><li><b>Buses:</b> State & private AC sleeper buses for shorter routes</li><li><b>Local:</b> Auto-rickshaws, Ola/Uber, local buses</li></ul><p>Ask about a specific destination for tailored transport advice!</p>';
    }
    return '<p>Getting to <b>' + esc(d.name) + '</b>:</p><ul><li>' + esc(d.transport) + '</li></ul>';
  }

  function buildStayResponse(dest, tier) {
    var d = dest ? findDest(dest.toLowerCase()) : null;
    if (!d) {
      return '<p>Accommodation options across India:</p><ul><li><b>Budget:</b> Zostel, Moustache hostels (₹400–1,000/night)</li><li><b>Mid-range:</b> OYO, Treebo, local guesthouses (₹1,500–4,000/night)</li><li><b>Luxury:</b> Taj, Oberoi, heritage havelis (₹8,000+/night)</li></ul><p>Tell me your destination for specific recommendations!</p>';
    }
    var stays = d.stay.map(function (s) {
      var parts = s.split(': ');
      return '<li><b>' + esc(parts[0].charAt(0).toUpperCase() + parts[0].slice(1)) + ':</b> ' + esc(parts[1]) + '</li>';
    });
    return '<p>Where to stay in <b>' + esc(d.name) + '</b>:</p><ul>' + stays.join('') + '</ul>' +
      '<p><b>Tip:</b> Book directly with guesthouses for better rates and local recommendations!</p>';
  }

  function buildActivitiesResponse(dest) {
    var d = dest ? findDest(dest.toLowerCase()) : null;
    if (!d) {
      return '<p>Tell me your destination and I\'ll give you a full activity list! In general, India offers:</p><ul><li>Historical forts, palaces and temples</li><li>Beach activities and water sports</li><li>Mountain trekking and adventure sports</li><li>Wildlife safaris and national parks</li><li>Yoga, meditation and wellness retreats</li><li>Local markets, food tours and cooking classes</li></ul>';
    }
    return '<p>Top things to do in <b>' + esc(d.name) + '</b>:</p><ul>' +
      d.activities.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') +
      '</ul>' +
      '<div class="msg-actions"><button class="msg-action-chip" data-ask="Itinerary for ' + d.name + '">Plan itinerary</button><button class="msg-action-chip" data-ask="Best food in ' + d.name + '">Food guide</button></div>';
  }

  /* ---------- Main response dispatcher ---------- */
  function getResponse(userMsg) {
    var q = userMsg.trim().toLowerCase();
    var ctx = getPageContext();

    if (/translat|how (do|to|can) (i |we )?(say|ask)|speak (hindi|tamil|telugu|kannada|malayalam|bengali|marathi|gujarati|punjabi)|language barrier/.test(q)) {
      return '<p>I can translate for you \ud83c\udf10 \u2014 pick the state you\'re visiting, type or speak, and show the result to locals.</p><div class="msg-actions"><button class="msg-action-chip" data-open-tr="1">Open translator</button></div>';
    }

    // Match response category
    var matched = null;
    var categories = Object.keys(responses);
    for (var i = 0; i < categories.length; i++) {
      var cat = responses[categories[i]];
      if (!cat.patterns) { continue; }
      for (var j = 0; j < cat.patterns.length; j++) {
        if (q.indexOf(cat.patterns[j]) > -1) {
          matched = cat;
          break;
        }
      }
      if (matched) break;
    }

    // Special: check greeting & thanks first (short queries)
    if (!matched || q.length < 10) {
      if (responses.greeting.patterns.some(function (p) { return q.indexOf(p) > -1; })) matched = responses.greeting;
      else if (responses.thanks.patterns.some(function (p) { return q.indexOf(p) > -1; })) matched = responses.thanks;
      else if (responses.help.patterns.some(function (p) { return q.indexOf(p) > -1; })) matched = responses.help;
    }

    if (matched) {
      return matched.handler(userMsg, ctx);
    }

    // Fallback
    var fallbacks = [
      '<p>I\'m not sure I caught that! Could you rephrase? I can help with:</p><ul><li>Destination recommendations</li><li>Itinerary planning</li><li>Budget estimates</li><li>Packing lists</li><li>Food, transport and stay tips</li></ul>',
      '<p>Hmm, let me think... I\'m best at travel questions! Try asking me things like "Best places to visit in December" or "Budget for 5 days in Goa".</p>',
      '<p>I\'m a travel assistant, so I\'m most helpful with destination, itinerary, budget, packing and food queries. What would you like to know?</p>'
    ];
    return fallbacks[Math.floor(Math.random() * fallbacks.length)];
  }

  /* ---------- Render functions ---------- */
  function renderMsg(role, html, timestamp) {
    var ts = timestamp || timeStr();
    var avatarLabel = role === 'bot' ? '\u2708' : 'ME';
    var div = document.createElement('div');
    div.className = 'msg ' + role;
    div.innerHTML =
      '<div class="msg-avatar">' + avatarLabel + '</div>' +
      '<div class="msg-body">' +
        '<div class="msg-bubble">' + html + '</div>' +
        '<span class="msg-time">' + esc(ts) + '</span>' +
      '</div>';
    msgArea.appendChild(div);
    scrollBottom();
    return div;
  }

  function scrollBottom() {
    msgArea.scrollTop = msgArea.scrollHeight;
  }

  function showTyping() {
    if (isTyping) return;
    isTyping = true;
    var div = document.createElement('div');
    div.className = 'msg bot typing-indicator';
    div.id = 'typing-indicator';
    div.innerHTML =
      '<div class="msg-avatar">\u2708</div>' +
      '<div class="typing-bubble"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div>';
    msgArea.appendChild(div);
    scrollBottom();
  }

  function hideTyping() {
    isTyping = false;
    var el = document.getElementById('typing-indicator');
    if (el) el.remove();
  }

  function updateContext() {
    var ctx = getPageContext();
    if (ctx.trip) {
      ctxStrip.className = 'chat-context show';
      ctxStrip.innerHTML = '<span class="chat-context-icon">\u2708\ufe0f</span> Planning: <b>' + esc(ctx.trip.name) + '</b> \u2192 ' + esc(ctx.trip.to);
    } else {
      ctxStrip.className = 'chat-context';
    }
  }

  /* ---------- Suggestions ---------- */
  var PAGE_SUGGESTIONS = {
    'dashboard.html': ['Where should I go next?', 'Best destinations under ₹20K', 'Help me plan a weekend trip'],
    'create-trip.html': ['Suggest a good itinerary', 'What should we pack?', 'Budget tips for group travel'],
    'planner.html': ['How can I lower my trip emissions?', 'What should I budget for food?', 'Help me choose between train and flight'],
    'trip.html': ['Activities for my destination', 'Best local food to try', 'What is the best time to visit?'],
    'explore.html': ['Compare Goa vs Manali', 'Best budget hill stations', 'Hidden gems in South India'],
    'index.html': ['Most popular destinations', 'Best time to travel in India', 'Group trip ideas']
  };

  function renderSuggestions() {
    if (suggestionsDismissed) { suggestionsEl.style.display = 'none'; return; }
    var page = location.pathname.split('/').pop() || 'index.html';
    var chips = PAGE_SUGGESTIONS[page] || PAGE_SUGGESTIONS['dashboard.html'];
    suggestionsEl.innerHTML = chips.map(function (s) {
      return '<button class="sugg-chip" data-ask="' + esc(s) + '">' + esc(s) + '</button>';
    }).join('');
    suggestionsEl.style.display = 'flex';
  }

  /* ---------- Send message ---------- */
  function sendMessage(text) {
    if (!text.trim()) return;
    suggestionsDismissed = true;
    suggestionsEl.style.display = 'none';

    var ts = timeStr();
    var userHtml = '<p>' + esc(text) + '</p>';
    renderMsg('user', userHtml, ts);
    history.push({ role: 'user', html: userHtml, ts: ts });

    inputEl.value = '';
    inputEl.style.height = '';
    sendBtn.disabled = true;
    showTyping();

    function finishResponse(resp) {
      hideTyping();
      var botTs = timeStr();
      renderMsg('bot', resp, botTs);
      history.push({ role: 'bot', html: resp, ts: botTs });
      saveHistory();
      persistConversation(text, resp);
      sendBtn.disabled = false;
      attachChipListeners();
    }

    var delay = 800 + Math.random() * 900;
    setTimeout(function () {
      if (!accountAvailable || !externalAIEnabled) {
        finishResponse(getResponse(text));
        return;
      }
      var context = getPageContext();
      chatRequest('/chat/assistant', {
        method: 'POST',
        body: JSON.stringify({
          userMessage: text,
          tripId: context.trip ? context.trip.id : undefined
        })
      }).then(function (result) {
        finishResponse(responseMarkup(result.reply));
      }).catch(function (error) {
        showSyncStatus('AI service unavailable; using the built-in guide. ' + error.message);
        finishResponse(getResponse(text));
      });
    }, delay);
  }

  /* ---------- Chip click delegation ---------- */
  function attachChipListeners() {
    var chips = msgArea.querySelectorAll('[data-ask]');
    chips.forEach(function (chip) {
      if (chip.getAttribute('data-bound')) return;
      chip.setAttribute('data-bound', '1');
      chip.addEventListener('click', function () {
        sendMessage(chip.getAttribute('data-ask'));
      });
    });
  }

  /* ---------- Translator mode ---------- */
  function setTranslator(on) {
    window_.classList.toggle('tr-mode', !!on);
    var b = document.getElementById('chat-tr-btn');
    if (b) b.classList.toggle('active', !!on);
    if (!on) return;
    var box = document.getElementById('chat-translator');
    if (box.getAttribute('data-ready')) return;
    function go() {
      if (window.TripSync && window.TripSync.mountTranslator) {
        window.TripSync.mountTranslator(box, { compact: true });
        box.setAttribute('data-ready', '1');
      }
    }
    if (window.TripSync && window.TripSync.mountTranslator) { go(); return; }
    box.innerHTML = '<p style="padding:12px">Loading translator\u2026</p>';
    var s = document.createElement('script');
    s.src = 'translator.js';
    s.onload = function () { box.innerHTML = ''; go(); };
    s.onerror = function () { box.innerHTML = '<p style="padding:12px">Could not load the translator.</p>'; };
    document.head.appendChild(s);
  }

  /* ---------- Quick actions ---------- */
  var QUICK_ACTIONS = [
    { icon: '\ud83c\udf0d', label: 'Recommend', ask: 'Suggest great destinations for me' },
    { icon: '\ud83d\uddd3\ufe0f', label: 'Itinerary', ask: 'Help me build a trip itinerary' },
    { icon: '\ud83d\udcb0', label: 'Budget', ask: 'Give me a budget estimate for my trip' },
    { icon: '\ud83e\uddf3', label: 'Packing', ask: 'What should I pack for my trip?' },
    { icon: '\ud83c\udf7d\ufe0f', label: 'Food', ask: 'What local food should I try?' },
    { icon: '\u2614', label: 'Season', ask: 'When is the best time to visit?' },
    { icon: '\ud83c\udf10', label: 'Translate', ask: 'Open translator', tr: true }
  ];

  /* ---------- Restore history ---------- */
  function restoreHistory() {
    if (!history.length) return;
    history.forEach(function (m) {
      renderMsg(m.role, m.html, m.ts);
    });
    scrollBottom();
    attachChipListeners();
  }

  /* ---------- Welcome message ---------- */
  function showWelcome() {
    var ctx = getPageContext();
    var name = (ctx.data.user && ctx.data.user.name) ? ', ' + ctx.data.user.name.split(' ')[0] : '';
    var tripLine = ctx.trip
      ? ' I can see you\'re planning <b>' + esc(ctx.trip.to) + '</b> — I\'m ready to help!'
      : ' I\'m your built-in travel guide — ask me about destinations, itineraries, budgets or packing!';
    var html =
      '<div class="chat-welcome">' +
        '<span class="hand">namaste\u2764\ufe0f</span>' +
        '<p>Hey' + esc(name) + '!' + tripLine + '</p>' +
      '</div>' +
      '<div class="msg-actions"><button class="msg-action-chip" data-ask="Where should I travel next?">Find destinations</button><button class="msg-action-chip" data-ask="Help me plan an itinerary">Plan a trip</button><button class="msg-action-chip" data-ask="What can you help with?">What can you do?</button></div>';
    renderMsg('bot', html, timeStr());
    history.push({ role: 'bot', html: html, ts: timeStr() });
    saveHistory();
    attachChipListeners();
  }

  /* ---------- Build DOM ---------- */
  function buildChatbot() {
    // FAB
    fab = document.createElement('button');
    fab.className = 'chat-fab';
    fab.setAttribute('aria-label', 'Open travel assistant');
    fab.innerHTML = '<span class="chat-fab-icon">✈</span><span class="chat-badge" id="chat-badge"></span>';

    // Window
    window_ = document.createElement('div');
    window_.className = 'chat-window';
    window_.setAttribute('aria-label', 'Tripsyc travel assistant');
    window_.innerHTML =
      '<div class="chat-header">' +
        '<div class="chat-avatar">✈</div>' +
        '<div class="chat-title">' +
          '<strong>TripBot</strong>' +
          '<small><span class="chat-status-dot"></span><span id="chat-mode">Built-in travel guide</span></small>' +
          '<small id="chat-sync-status" role="status"></small>' +
        '</div>' +
        '<div class="chat-header-actions">' +
          '<button class="chat-icon-btn" id="chat-tr-btn" title="Translator">\ud83c\udf10</button>' +
          '<button class="chat-icon-btn" id="chat-clear-btn" title="Clear history">⌫</button>' +
          '<button class="chat-icon-btn" id="chat-close-btn" title="Close">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="chat-context" id="chat-context"></div>' +
      '<div class="chat-messages" id="chat-messages"></div>' +
      '<div class="chat-translator" id="chat-translator"></div>' +
      '<div class="chat-suggestions" id="chat-suggestions" style="display:none"></div>' +
      '<div class="chat-quick-bar" id="chat-quick-bar"></div>' +
      '<div class="chat-input-bar">' +
        '<textarea id="chat-input" rows="1" placeholder="Ask about destinations, budget, packing…" aria-label="Message TripBot"></textarea>' +
        '<button class="chat-send-btn" id="chat-send-btn" aria-label="Send" disabled>➤</button>' +
      '</div>';

    document.body.appendChild(fab);
    document.body.appendChild(window_);

    // Cache refs
    msgArea = document.getElementById('chat-messages');
    inputEl = document.getElementById('chat-input');
    sendBtn = document.getElementById('chat-send-btn');
    ctxStrip = document.getElementById('chat-context');
    suggestionsEl = document.getElementById('chat-suggestions');

    // Quick actions bar
    var qBar = document.getElementById('chat-quick-bar');
    qBar.innerHTML = QUICK_ACTIONS.map(function (a) {
      return '<button class="quick-action" data-ask="' + esc(a.ask) + '"' + (a.tr ? ' data-tr="1"' : '') + '>' +
        '<span class="qa-icon">' + a.icon + '</span>' +
        a.label +
        '</button>';
    }).join('');

    // Populate history or welcome
    history = readHistory();
    if (history.length > 0) {
      restoreHistory();
    } else {
      showWelcome();
    }

    renderSuggestions();
    updateContext();

    // Show badge if unopened history exists
    if (history.length > 0 && !sessionStorage.getItem('chat_opened')) {
      var badge = document.getElementById('chat-badge');
      if (badge) badge.classList.add('show');
    }
  }

  /* ---------- Event wiring ---------- */
  function wireEvents() {
    // FAB toggle
    fab.addEventListener('click', function () {
      isOpen ? closeChat() : openChat();
    });

    // Close btn
    document.getElementById('chat-close-btn').addEventListener('click', closeChat);

    // Clear btn
    document.getElementById('chat-clear-btn').addEventListener('click', function () {
      if (!confirm('Clear chat history?')) return;
      function clearLocalHistory() {
        history = [];
        conversationId = null;
        saveHistory();
        msgArea.innerHTML = '';
        suggestionsDismissed = false;
        showWelcome();
        renderSuggestions();
      }
      if (!accountAvailable || !conversationId) {
        clearLocalHistory();
        return;
      }
      chatRequest('/chat/conversations/' + encodeURIComponent(conversationId), { method: 'DELETE' })
        .then(clearLocalHistory)
        .catch(function (error) { showSyncStatus('Could not clear saved history: ' + error.message); });
    });

    // Send btn
    sendBtn.addEventListener('click', function () {
      sendMessage(inputEl.value);
    });

    // Input: auto-resize + enable send
    inputEl.addEventListener('input', function () {
      sendBtn.disabled = !inputEl.value.trim();
      inputEl.style.height = '';
      inputEl.style.height = Math.min(inputEl.scrollHeight, 110) + 'px';
    });

    // Enter to send (Shift+Enter for newline)
    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (inputEl.value.trim()) sendMessage(inputEl.value);
      }
    });

    // Quick actions
    document.getElementById('chat-quick-bar').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-ask]');
      if (btn && btn.hasAttribute('data-tr')) { setTranslator(true); return; }
      if (btn) sendMessage(btn.getAttribute('data-ask'));
    });

    // Translator toggle
    document.getElementById('chat-tr-btn').addEventListener('click', function () {
      setTranslator(!window_.classList.contains('tr-mode'));
    });

    // Suggestion chips
    suggestionsEl.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-ask]');
      if (chip) sendMessage(chip.getAttribute('data-ask'));
    });

    // Message area chip clicks (delegated)
    msgArea.addEventListener('click', function (e) {
      if (e.target.closest('[data-open-tr]')) { setTranslator(true); return; }
      var chip = e.target.closest('[data-ask]');
      if (chip && !chip.getAttribute('data-bound')) sendMessage(chip.getAttribute('data-ask'));
    });

    // Close on backdrop click
    document.addEventListener('click', function (e) {
      if (isOpen && !window_.contains(e.target) && !fab.contains(e.target)) {
        closeChat();
      }
    });

    // Escape key
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen) closeChat();
    });
  }

  function openChat() {
    isOpen = true;
    fab.classList.add('open');
    fab.setAttribute('aria-label', 'Close travel assistant');
    window_.classList.add('visible');
    updateContext();
    var badge = document.getElementById('chat-badge');
    if (badge) badge.classList.remove('show');
    sessionStorage.setItem('chat_opened', '1');
    setTimeout(function () { inputEl.focus(); }, 300);
  }

  function closeChat() {
    isOpen = false;
    fab.classList.remove('open');
    fab.setAttribute('aria-label', 'Open travel assistant');
    window_.classList.remove('visible');
  }

  /* ---------- Boot ---------- */
  function init() {
    // Load CSS
    if (!document.querySelector('link[href="chatbot.css"]')) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'chatbot.css';
      document.head.appendChild(link);
    }
    buildChatbot();
    wireEvents();
    syncConversation();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
