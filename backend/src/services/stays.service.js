const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");
const { STAY_CATEGORIES } = require("../schemas/stay.schema");

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const SEARCH_CACHE_TTL_MS = 30 * 60 * 1000;
const searchCache = new Map();
let catalogCache = null;

function cleanString(value, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function cleanSite(url) {
  let raw = cleanString(url);
  if (/^www\./i.test(raw)) raw = "https://" + raw;
  return /^https?:\/\//i.test(raw) ? raw : "";
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10;
}

function calculateNights(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 1;
  const start = new Date(checkIn.slice(0, 10) + "T00:00:00Z");
  const end = new Date(checkOut.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  if (end < start) {
    throw new HttpError(400, "Check-out date cannot be before check-in date.");
  }
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
  return Math.max(1, diffDays);
}

function loadStaticCatalog() {
  if (catalogCache) return catalogCache;
  const root = path.resolve(__dirname, "../../..");
  const entries = [];
  function readWindowVar(file, key) {
    try {
      const src = fs.readFileSync(path.join(root, "data", file), "utf8");
      const ctx = { window: {} };
      vm.runInNewContext(src, ctx, { filename: file, timeout: 2000 });
      return ctx.window[key] || [];
    } catch {
      return [];
    }
  }
  for (const r of readWindowVar("india.js", "TS_INDIA")) {
    const places = String(r.d || "")
      .split("|")
      .map((s) => s.slice(0, s.lastIndexOf(":")).trim())
      .filter(Boolean);
    for (const name of places) {
      entries.push({
        id: `india|${r.n}|${name}`,
        name,
        country: "India",
        region: r.n,
        costTier: String(r.tier || "2"),
        bestSeason: r.best || "",
        siblings: places.filter((p) => p !== name).slice(0, 6),
      });
    }
  }
  for (const cont of readWindowVar("world.js", "TS_WORLD")) {
    for (const c of cont.countries || []) {
      const places = String(c.d || "")
        .split("|")
        .map((s) => s.slice(0, s.lastIndexOf(":")).trim())
        .filter(Boolean);
      for (const name of places) {
        entries.push({
          id: `world|${cont.cont}|${c.n}|${name}`,
          name,
          country: c.n,
          region: cont.cont,
          costTier: String(c.tier || "2"),
          bestSeason: c.best || "",
          siblings: places.filter((p) => p !== name).slice(0, 6),
        });
      }
    }
  }
  catalogCache = entries;
  return catalogCache;
}

async function resolveDestinationContext(destinationQuery) {
  const clean = cleanString(destinationQuery);
  const lower = clean.toLowerCase();
  const primaryPart = lower.split(",")[0].trim();

  const catalog = loadStaticCatalog();
  let match = catalog.find((d) => d.name.toLowerCase() === primaryPart) || null;
  let regionOnlyMatch = null;
  if (!match) {
    regionOnlyMatch = catalog.find((d) => d.region.toLowerCase() === primaryPart) || null;
  }
  if (!match && !regionOnlyMatch) {
    match =
      catalog.find((d) => d.name.toLowerCase().includes(primaryPart) || primaryPart.includes(d.name.toLowerCase())) ||
      null;
  }

  if (!match && !regionOnlyMatch) {
    try {
      const dbDest = await prisma.destination.findFirst({
        where: { name: { contains: primaryPart } },
      });
      if (dbDest) {
        match = {
          id: dbDest.id,
          name: dbDest.name,
          country: dbDest.country || "India",
          region: dbDest.region || "",
          costTier: dbDest.costTier || "2",
          bestSeason: dbDest.bestSeason || "",
          siblings: [],
        };
      }
    } catch {
      // Ignore DB lookup fallback errors
    }
  }

  if (regionOnlyMatch) {
    return {
      query: clean,
      displayName: regionOnlyMatch.region,
      region: regionOnlyMatch.region,
      country: regionOnlyMatch.country,
      costTier: Number(regionOnlyMatch.costTier) || 2,
      bestSeason: regionOnlyMatch.bestSeason,
      siblings: [regionOnlyMatch.name, ...(regionOnlyMatch.siblings || [])].slice(0, 6),
    };
  }

  return {
    query: clean,
    displayName: match ? match.name : clean,
    region: match ? match.region : "",
    country: match ? match.country : "India",
    costTier: match ? Number(match.costTier) || 2 : 2,
    bestSeason: match ? match.bestSeason : "",
    siblings: match ? match.siblings : [],
  };
}

async function fetchJsonWithTimeout(url, ms = 7500) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "TripsycTravelPlanner/1.0 (https://localhost)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
  return res.json();
}

async function geocodeDestination(destCtx) {
  const searchTerms = [
    destCtx.region && destCtx.country === "India"
      ? `${destCtx.displayName}, ${destCtx.region}, India`
      : destCtx.displayName,
    destCtx.query,
  ];

  // Try Wikipedia search first (fast, CORS/rate-limit friendly)
  for (const term of searchTerms) {
    try {
      const wikiUrl =
        "https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=1&prop=coordinates|pageimages&piprop=thumbnail&pithumbsize=900&gsrsearch=" +
        encodeURIComponent(term);
      const data = await fetchJsonWithTimeout(wikiUrl, 5000);
      const pages = data && data.query && data.query.pages;
      if (pages) {
        const first = pages[Object.keys(pages)[0]];
        const coord = first && first.coordinates && first.coordinates[0];
        if (coord) {
          return {
            lat: coord.lat,
            lon: coord.lon,
            thumb: first.thumbnail && first.thumbnail.source ? first.thumbnail.source : "",
          };
        }
      }
    } catch {
      // Fall through to Nominatim
    }
  }

  // Fallback to Nominatim geocoding
  try {
    const nomUrl =
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=" +
      encodeURIComponent(searchTerms[0]);
    const list = await fetchJsonWithTimeout(nomUrl, 6000);
    if (Array.isArray(list) && list[0]) {
      return {
        lat: Number(list[0].lat),
        lon: Number(list[0].lon),
        thumb: "",
      };
    }
  } catch {
    // Offline or blocked
  }

  return null;
}

async function fetchNearbyAttractions(lat, lon, destCtx) {
  const attractions = [];
  if (lat != null && lon != null) {
    try {
      const url =
        `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=geosearch&gscoord=${lat}|${lon}&gsradius=20000&gslimit=12`;
      const data = await fetchJsonWithTimeout(url, 5000);
      for (const item of (data && data.query && data.query.geosearch) || []) {
        if (item.title && item.title.toLowerCase() !== destCtx.displayName.toLowerCase()) {
          attractions.push({
            name: item.title,
            lat: item.lat,
            lon: item.lon,
          });
        }
      }
    } catch {
      // Ignore upstream errors
    }
  }
  return attractions;
}

function classifyOsmStay(tags) {
  const tourism = String(tags.tourism || "").toLowerCase();
  const name = String(tags.name || "").toLowerCase();
  const stars = parseInt(tags.stars, 10) || 0;

  if (tourism === "resort" || /\bresort\b|\bretreat\b/.test(name)) return "Resorts";
  if (
    tourism === "apartment" ||
    tourism === "chalet" ||
    /\bhomestay\b|\bhome stay\b|\bvilla\b|\bcottage\b|\bb&b\b/.test(name)
  ) {
    return "Homestays";
  }
  if (tourism === "guest_house" || /\bguest\s*house\b|\binn\b/.test(name)) return "Guest Houses";
  if (
    stars >= 4 ||
    /\bpalace\b|\bluxury\b|\btaj\b|\boberoi\b|\bleela\b|\bitc\b|\bmarriott\b|\bhyatt\b|\bhilton\b|\bradisson\b|\bsheraton\b/.test(
      name
    )
  ) {
    return "Luxury Hotels";
  }
  if (tourism === "hostel" || tourism === "motel" || stars === 1 || stars === 2 || /\bhostel\b|\blodge\b|\bbudget\b/.test(name)) {
    return "Budget Hotels";
  }
  if (stars === 3) return "3-Star Hotels";
  return "3-Star Hotels";
}

function extractOsmFacilities(tags, category) {
  const facilities = [];
  const internet = String(tags.internet_access || tags.wifi || "").toLowerCase();
  if (internet && internet !== "no") facilities.push("Wi-Fi");
  if (tags.parking && tags.parking !== "no") facilities.push("Parking");
  if (tags.breakfast && tags.breakfast !== "no") facilities.push("Breakfast");
  if (tags.swimming_pool && tags.swimming_pool !== "no") facilities.push("Pool");
  if (tags.air_conditioning && tags.air_conditioning !== "no") facilities.push("AC");
  if (tags.restaurant && tags.restaurant !== "no") facilities.push("Restaurant");
  if (tags.pets && tags.pets !== "no") facilities.push("Pet Friendly");
  if (tags.wheelchair === "yes") facilities.push("Accessible");

  if (!facilities.length) {
    if (category === "Luxury Hotels") return ["Wi-Fi", "AC", "Pool", "Restaurant", "Breakfast", "Parking"];
    if (category === "Resorts") return ["Wi-Fi", "Pool", "Restaurant", "Parking", "Garden"];
    if (category === "3-Star Hotels") return ["Wi-Fi", "AC", "Breakfast", "Parking"];
    if (category === "Homestays") return ["Wi-Fi", "Breakfast", "Parking"];
    if (category === "Guest Houses") return ["Wi-Fi", "Parking"];
    return ["Wi-Fi"];
  }
  return facilities;
}

function estimatePricePerNight(category, costTier, stars, seedValue) {
  const tierFactor = costTier === 3 ? 1.45 : costTier === 1 ? 0.8 : 1.0;
  const ranges = {
    "Budget Hotels": [900, 1900],
    "Guest Houses": [1300, 2600],
    Homestays: [1600, 3400],
    "3-Star Hotels": [2400, 4800],
    Resorts: [4200, 8800],
    "Luxury Hotels": [7500, 16500],
  };
  const [minP, maxP] = ranges[category] || [2200, 4500];
  let hash = 0;
  for (let i = 0; i < seedValue.length; i++) {
    hash = (hash * 31 + seedValue.charCodeAt(i)) % 1000;
  }
  const ratio = hash / 1000;
  let price = (minP + (maxP - minP) * ratio) * tierFactor;
  if (stars >= 4 && category !== "Luxury Hotels") price *= 1.2;
  return Math.round(price / 50) * 50;
}

function buildBookingLinks(name, destination) {
  const q = encodeURIComponent(`${name} ${destination}`.trim());
  const cityQ = encodeURIComponent(destination.trim());
  return {
    googleHotels: `https://www.google.com/travel/hotels?q=${q}`,
    bookingCom: `https://www.booking.com/searchresults.html?ss=${q}`,
    makeMyTrip: `https://www.makemytrip.com/hotels/hotel-listing/?searchText=${cityQ}`,
    googleMaps: `https://www.google.com/maps/search/?api=1&query=${q}`,
  };
}

function categoryFallbackImage(category) {
  const map = {
    "Budget Hotels": "assets/stays/budget.svg",
    "3-Star Hotels": "assets/stays/threestar.svg",
    "Luxury Hotels": "assets/stays/luxury.svg",
    Homestays: "assets/stays/homestay.svg",
    Resorts: "assets/stays/resort.svg",
    "Guest Houses": "assets/stays/guesthouse.svg",
  };
  return map[category] || "assets/stays/threestar.svg";
}

function nearestAttractionFor(lat, lon, attractions, destCtx, fallbackIndex = 0) {
  if (lat != null && lon != null && attractions.length) {
    let best = null;
    for (const a of attractions) {
      const dist = haversineKm(lat, lon, a.lat, a.lon);
      if (!best || dist < best.distanceKm) {
        best = { name: a.name, distanceKm: dist };
      }
    }
    if (best) return best;
  }
  const fallbackNames = [
    `${destCtx.displayName} Town Centre`,
    ...(destCtx.siblings || []),
    `${destCtx.displayName} Viewpoint`,
  ];
  const label = fallbackNames[fallbackIndex % fallbackNames.length];
  const approxDist = Math.round((0.8 + (fallbackIndex % 5) * 1.1) * 10) / 10;
  return { name: label, distanceKm: approxDist };
}

async function queryOverpassStays(lat, lon) {
  const q = `[out:json][timeout:12];nwr["tourism"~"^(hotel|hostel|guest_house|resort|motel|apartment|chalet|homestay)$"]["name"](around:12000,${lat},${lon});out center tags 60;`;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const data = await fetchJsonWithTimeout(`${endpoint}?data=${encodeURIComponent(q)}`, 9000);
      if (data && Array.isArray(data.elements) && data.elements.length) {
        return data.elements;
      }
    } catch {
      // Try next Overpass mirror
    }
  }
  return [];
}

async function queryNominatimStays(destinationLabel) {
  try {
    const url =
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=15&addressdetails=1&extratags=1&q=" +
      encodeURIComponent(`hotel resort homestay guest house in ${destinationLabel}`);
    const list = await fetchJsonWithTimeout(url, 7000);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function buildSampleListings(destCtx, attractions, existingCategories, nights, destThumb) {
  const place = destCtx.displayName;
  const regionText = [destCtx.region, destCtx.country].filter(Boolean).join(", ");
  const templates = [
    {
      category: "Budget Hotels",
      name: `${place} Backpacker Inn`,
      area: `Near ${place} Bus Stand`,
      facilities: ["Wi-Fi", "Parking"],
      rating: 3.9,
      stars: 2,
    },
    {
      category: "3-Star Hotels",
      name: `Hotel ${place} Central`,
      area: `Main Market Road, ${place}`,
      facilities: ["Wi-Fi", "AC", "Breakfast", "Parking", "Restaurant"],
      rating: 4.2,
      stars: 3,
    },
    {
      category: "Luxury Hotels",
      name: `The Grand ${place} Heritage`,
      area: `Panoramic Ridge, ${place}`,
      facilities: ["Wi-Fi", "AC", "Pool", "Breakfast", "Restaurant", "Parking"],
      rating: 4.7,
      stars: 5,
    },
    {
      category: "Homestays",
      name: `${place} Courtyard Homestay`,
      area: `Old Town Quarter, ${place}`,
      facilities: ["Wi-Fi", "Breakfast", "Parking", "Pet Friendly"],
      rating: 4.5,
      stars: 0,
    },
    {
      category: "Resorts",
      name: `${place} Valley Resort & Spa`,
      area: `Scenic Outskirts, ${place}`,
      facilities: ["Wi-Fi", "Pool", "Restaurant", "Breakfast", "Parking"],
      rating: 4.4,
      stars: 4,
    },
    {
      category: "Guest Houses",
      name: `${place} Travellers Guest House`,
      area: `Station Road, ${place}`,
      facilities: ["Wi-Fi", "Parking", "Breakfast"],
      rating: 4.0,
      stars: 0,
    },
  ];

  const out = [];
  templates.forEach((tpl, idx) => {
    // Only add sample entries for categories not well represented yet, or if no live results exist
    if (existingCategories.has(tpl.category)) return;
    const slug = `${place}-${tpl.category}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const pricePerNight = estimatePricePerNight(tpl.category, destCtx.costTier, tpl.stars, slug);
    const totalPrice = Math.round(pricePerNight * nights * 100) / 100;
    const nearest = nearestAttractionFor(null, null, attractions, destCtx, idx);
    const links = buildBookingLinks(tpl.name, place);

    out.push({
      id: `sample-${slug}`,
      name: tpl.name,
      category: tpl.category,
      destination: place,
      address: `${tpl.area}${regionText ? ", " + regionText : ""}`,
      imageUrl: idx === 1 && destThumb ? destThumb : categoryFallbackImage(tpl.category),
      fallbackImageUrl: categoryFallbackImage(tpl.category),
      pricePerNight,
      totalPrice,
      priceEstimated: true,
      rating: tpl.rating,
      ratingEstimated: true,
      reviewCount: 0,
      reviews: [],
      facilities: tpl.facilities,
      nearbyAttraction: nearest.name,
      distanceKm: nearest.distanceKm,
      phone: "",
      email: "",
      website: "",
      bookingUrl: links.bookingCom,
      bookingLinks: links,
      stars: tpl.stars,
      lat: null,
      lon: null,
      sourceType: "estimated",
      isSample: true,
      availabilityNote: "Sample / estimated listing — confirm real availability and rates on external booking sites.",
    });
  });

  return out;
}

async function attachDatabaseReviews(stays) {
  if (!stays.length) return stays;
  const ids = stays.map((s) => s.id);
  const reviews = await prisma.stayReview.findMany({
    where: { stayId: { in: ids } },
    orderBy: { createdAt: "desc" },
  });

  const byStay = new Map();
  for (const r of reviews) {
    if (!byStay.has(r.stayId)) byStay.set(r.stayId, []);
    byStay.get(r.stayId).push({
      id: r.id,
      authorName: r.authorName,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt.toISOString(),
    });
  }

  return stays.map((stay) => {
    const stayReviews = byStay.get(stay.id) || [];
    if (stayReviews.length) {
      const avg = stayReviews.reduce((sum, item) => sum + item.rating, 0) / stayReviews.length;
      return {
        ...stay,
        rating: Math.round(avg * 10) / 10,
        ratingEstimated: false,
        reviewCount: stayReviews.length,
        reviews: stayReviews,
      };
    }
    return stay;
  });
}

async function searchStays({ destination, checkIn, checkOut, adults = 2, rooms = 1, budget }) {
  const nights = calculateNights(checkIn, checkOut);
  const destCtx = await resolveDestinationContext(destination);
  const cacheKey = `${destCtx.displayName.toLowerCase()}|${destCtx.region.toLowerCase()}`;

  let cached = searchCache.get(cacheKey);
  if (!cached || Date.now() - cached.fetchedAt > SEARCH_CACHE_TTL_MS) {
    const geo = await geocodeDestination(destCtx);
    const attractions = await fetchNearbyAttractions(geo && geo.lat, geo && geo.lon, destCtx);

    let rawOsm = [];
    if (geo && geo.lat != null && geo.lon != null) {
      rawOsm = await queryOverpassStays(geo.lat, geo.lon);
    }

    const mappedLive = [];
    const seenNames = new Set();

    for (const el of rawOsm) {
      const t = el.tags || {};
      const name = cleanString(t.name);
      if (!name || seenNames.has(name.toLowerCase())) continue;
      seenNames.add(name.toLowerCase());

      const center = el.center || el;
      const lat = typeof center.lat === "number" ? center.lat : null;
      const lon = typeof center.lon === "number" ? center.lon : null;
      const category = classifyOsmStay(t);
      const stars = parseInt(t.stars, 10) || (category === "3-Star Hotels" ? 3 : category === "Luxury Hotels" ? 5 : 0);
      const facilities = extractOsmFacilities(t, category);
      const addressParts = [
        t["addr:housenumber"],
        t["addr:street"],
        t["addr:suburb"] || t["addr:neighbourhood"],
        t["addr:city"] || t["addr:town"] || destCtx.displayName,
        t["addr:state"] || destCtx.region,
      ].filter(Boolean);
      const address = addressParts.length
        ? addressParts.join(", ")
        : `${destCtx.displayName}${destCtx.region ? ", " + destCtx.region : ""}`;

      const phone = cleanString(String(t.phone || t["contact:phone"] || t["contact:mobile"] || "").split(";")[0]);
      const email = cleanString(String(t.email || t["contact:email"] || "").split(";")[0]);
      const website = cleanSite(t.website || t["contact:website"]);
      const id = `osm${el.type}${el.id}`;
      const pricePerNight = estimatePricePerNight(category, destCtx.costTier, stars, id);
      const nearest = nearestAttractionFor(lat, lon, attractions, destCtx, mappedLive.length);
      const links = buildBookingLinks(name, destCtx.displayName);

      mappedLive.push({
        id,
        name,
        category,
        destination: destCtx.displayName,
        address,
        imageUrl: categoryFallbackImage(category),
        fallbackImageUrl: categoryFallbackImage(category),
        pricePerNight,
        priceEstimated: true,
        rating: stars ? Math.min(4.8, 3.2 + stars * 0.3) : 4.0,
        ratingEstimated: true,
        reviewCount: 0,
        reviews: [],
        facilities,
        nearbyAttraction: nearest.name,
        distanceKm: nearest.distanceKm,
        phone,
        email,
        website,
        bookingUrl: website || links.bookingCom,
        bookingLinks: links,
        stars,
        lat,
        lon,
        sourceType: "openstreetmap",
        isSample: false,
        availabilityNote: "Property listed via OpenStreetMap. Nightly price is an estimate; confirm live availability on booking site.",
      });
    }

    if (mappedLive.length < 4) {
      const nomList = await queryNominatimStays(destCtx.displayName);
      for (const item of nomList) {
        const name = cleanString(item.name);
        if (!name || seenNames.has(name.toLowerCase())) continue;
        seenNames.add(name.toLowerCase());
        const t = item.extratags || {};
        const addr = item.address || {};
        const category = classifyOsmStay({ ...t, name, tourism: item.type || t.tourism || "hotel" });
        const stars = parseInt(t.stars, 10) || 0;
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        const id = `nom${item.osm_type}${item.osm_id}`;
        const pricePerNight = estimatePricePerNight(category, destCtx.costTier, stars, id);
        const nearest = nearestAttractionFor(lat, lon, attractions, destCtx, mappedLive.length);
        const links = buildBookingLinks(name, destCtx.displayName);
        const address = [addr.road, addr.suburb, addr.city || addr.town || destCtx.displayName, addr.state || destCtx.region]
          .filter(Boolean)
          .join(", ");

        mappedLive.push({
          id,
          name,
          category,
          destination: destCtx.displayName,
          address: address || destCtx.displayName,
          imageUrl: categoryFallbackImage(category),
          fallbackImageUrl: categoryFallbackImage(category),
          pricePerNight,
          priceEstimated: true,
          rating: stars ? Math.min(4.8, 3.2 + stars * 0.3) : 4.0,
          ratingEstimated: true,
          reviewCount: 0,
          reviews: [],
          facilities: extractOsmFacilities(t, category),
          nearbyAttraction: nearest.name,
          distanceKm: nearest.distanceKm,
          phone: cleanString(String(t.phone || t["contact:phone"] || "").split(";")[0]),
          email: cleanString(String(t.email || t["contact:email"] || "").split(";")[0]),
          website: cleanSite(t.website || t["contact:website"]),
          bookingUrl: cleanSite(t.website || t["contact:website"]) || links.bookingCom,
          bookingLinks: links,
          stars,
          lat: Number.isFinite(lat) ? lat : null,
          lon: Number.isFinite(lon) ? lon : null,
          sourceType: "openstreetmap",
          isSample: false,
          availabilityNote: "Property listed via OpenStreetMap. Nightly price is an estimate; confirm live availability on booking site.",
        });
      }
    }

    cached = {
      fetchedAt: Date.now(),
      geo,
      attractions,
      liveStays: mappedLive,
    };
    if (searchCache.size > 80) {
      const oldestKey = searchCache.keys().next().value;
      searchCache.delete(oldestKey);
    }
    searchCache.set(cacheKey, cached);
  }

  // Compute totalPrice = pricePerNight * nights on live stays
  const liveWithTotals = cached.liveStays.map((s) => ({
    ...s,
    totalPrice: Math.round(s.pricePerNight * nights * 100) / 100,
  }));

  const presentCategories = new Set(liveWithTotals.map((s) => s.category));
  const samples = buildSampleListings(
    destCtx,
    cached.attractions,
    presentCategories,
    nights,
    cached.geo && cached.geo.thumb ? cached.geo.thumb : ""
  );

  // Combine live OSM stays + clearly labeled sample listings for missing categories
  let combined = [...liveWithTotals, ...samples];
  combined = await attachDatabaseReviews(combined);

  // Rank closer to budget first when budget is provided, prioritizing live OSM listings
  const targetBudget = Number(budget);
  if (Number.isFinite(targetBudget) && targetBudget > 0) {
    combined.sort((a, b) => {
      const aWithin = a.pricePerNight <= targetBudget ? 0 : 1;
      const bWithin = b.pricePerNight <= targetBudget ? 0 : 1;
      if (aWithin !== bWithin) return aWithin - bWithin;
      if (a.isSample !== b.isSample) return a.isSample ? 1 : -1;
      return Math.abs(a.pricePerNight - targetBudget) - Math.abs(b.pricePerNight - targetBudget);
    });
  } else {
    combined.sort((a, b) => {
      if (a.isSample !== b.isSample) return a.isSample ? 1 : -1;
      return a.pricePerNight - b.pricePerNight;
    });
  }

  return {
    query: {
      destination: destCtx.displayName,
      rawDestination: destination,
      region: destCtx.region,
      country: destCtx.country,
      checkIn: checkIn || "",
      checkOut: checkOut || "",
      nights,
      adults,
      rooms,
      budgetPerNight: Number.isFinite(targetBudget) && targetBudget > 0 ? targetBudget : null,
    },
    categories: STAY_CATEGORIES,
    liveCount: liveWithTotals.length,
    sampleCount: samples.length,
    stays: combined,
    attractions: cached.attractions.slice(0, 6),
    disclaimer:
      "Nightly prices and sample listings are estimates when live partner rates are unavailable. Use Book Now links to check live room availability and final prices.",
  };
}

function serializeSavedStay(record) {
  return {
    id: record.id,
    tripId: record.tripId,
    externalId: record.externalId,
    name: record.name,
    category: record.category,
    destination: record.destination,
    address: record.address,
    imageUrl: record.imageUrl,
    pricePerNight: Number(record.pricePerNight),
    nights: record.nights,
    adults: record.adults,
    rooms: record.rooms,
    totalPrice: Number(record.totalPrice),
    currency: record.currency,
    rating: record.rating,
    reviewCount: record.reviewCount,
    facilities: Array.isArray(record.facilities) ? record.facilities : [],
    nearbyAttraction: record.nearbyAttraction,
    distanceKm: record.distanceKm,
    phone: record.phone,
    website: record.website,
    bookingUrl: record.bookingUrl,
    checkIn: record.checkIn ? record.checkIn.toISOString().slice(0, 10) : "",
    checkOut: record.checkOut ? record.checkOut.toISOString().slice(0, 10) : "",
    sourceType: record.sourceType,
    notes: record.notes,
    travelDetailId: record.travelDetailId || "",
    createdAt: record.createdAt.toISOString(),
  };
}

module.exports = {
  calculateNights,
  searchStays,
  serializeSavedStay,
  resolveDestinationContext,
};
