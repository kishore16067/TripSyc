const express = require("express");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");
const env = require("../config/env");
const { lookupCoords, haversineKm } = require("../utils/distance");

const router = express.Router();

const ccRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many map requests. Please wait a moment and try again." },
});

router.use(ccRateLimit);

const geocodeCache = new Map();
const routeCache = new Map();
const nearbyCache = new Map();
const MAX_CACHE = 250;

function cacheSet(map, key, val) {
  if (map.has(key)) map.delete(key);
  map.set(key, { val, at: Date.now() });
  if (map.size > MAX_CACHE) {
    map.delete(map.keys().next().value);
  }
}

function cacheGet(map, key, maxAgeMs) {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > maxAgeMs) {
    map.delete(key);
    return null;
  }
  return entry.val;
}

async function fetchWithRetry(url, options = {}, timeoutMs = 8000, retries = 1) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
      });
      // Do not retry client or rate-limit blocks (403/429/4xx)
      if (response.ok || (response.status >= 400 && response.status < 500)) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
  throw lastError || new Error("Network request failed.");
}

// GET /api/command-centre/config — returns backend-configured map tile providers
router.get("/config", (req, res) => {
  res.json({
    primaryTile: {
      url: env.MAP_TILE_URL,
      attribution: env.MAP_TILE_ATTRIBUTION,
      maxZoom: 19,
    },
    fallbackTile: {
      url: env.MAP_FALLBACK_TILE_URL,
      attribution: env.MAP_FALLBACK_TILE_ATTRIBUTION,
      maxZoom: 19,
    },
  });
});

const routeSchema = z.object({
  waypoints: z.array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])).min(2).max(25),
  profile: z.enum(["driving", "walking", "cycling"]).default("driving"),
});

// GET /api/command-centre/geocode?q=...&near=...
router.get("/geocode", async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 180);
  const near = String(req.query.near || "").trim().slice(0, 120);
  if (!q) return res.status(400).json({ error: "Query parameter q is required." });

  const cacheKey = `${q.toLowerCase()}|${near.toLowerCase()}`;
  const cached = cacheGet(geocodeCache, cacheKey, 24 * 60 * 60 * 1000);
  if (cached) return res.json({ ...cached, cached: true });

  if (!near || q.toLowerCase() === near.toLowerCase()) {
    const local = lookupCoords(q);
    if (local) {
      const result = { lat: local[0], lon: local[1], label: q, source: "catalog" };
      cacheSet(geocodeCache, cacheKey, result);
      return res.json(result);
    }
  }

  const fullQuery = near && !q.toLowerCase().includes(near.toLowerCase()) ? `${q}, ${near}` : q;
  try {
    const base = env.MAP_NOMINATIM_URL.replace(/\/+$/, "");
    const url = `${base}/search?format=jsonv2&limit=1&q=${encodeURIComponent(fullQuery)}`;
    const r = await fetchWithRetry(url, {
      headers: { "User-Agent": "TripsycTravelPlanner/1.0 (https://tripsyc.onrender.com)" },
    }, 8000, 1);
    if (r.ok) {
      const list = await r.json();
      if (Array.isArray(list) && list[0] && list[0].lat && list[0].lon) {
        const result = {
          lat: Number(list[0].lat),
          lon: Number(list[0].lon),
          label: list[0].display_name || fullQuery,
          source: "nominatim",
        };
        cacheSet(geocodeCache, cacheKey, result);
        return res.json(result);
      }
    }
  } catch (err) {
    // Fall through to catalog fallback
  }

  const fallback = lookupCoords(q) || (near ? lookupCoords(near) : null);
  if (fallback) {
    const result = { lat: fallback[0], lon: fallback[1], label: q, source: "catalog-fallback" };
    cacheSet(geocodeCache, cacheKey, result);
    return res.json(result);
  }

  return res.status(404).json({ error: "Could not locate that place." });
});

// POST /api/command-centre/route
router.post("/route", async (req, res) => {
  const parsed = routeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Provide at least 2 valid [lat, lon] waypoints." });
  }
  const { waypoints, profile } = parsed.data;
  const speedKmh = profile === "walking" ? 4.8 : profile === "cycling" ? 15 : 42;
  const osrmProfile = profile === "walking" ? "foot" : profile === "cycling" ? "bike" : "driving";
  const coordsParam = waypoints.map(([lat, lon]) => `${lon},${lat}`).join(";");
  const cacheKey = `${osrmProfile}|${waypoints.map(([la, lo]) => `${la.toFixed(4)},${lo.toFixed(4)}`).join(";")}`;
  const cached = cacheGet(routeCache, cacheKey, 60 * 60 * 1000);
  if (cached) return res.json({ ...cached, cached: true });

  try {
    const base = env.MAP_OSRM_URL.replace(/\/+$/, "");
    const url = `${base}/route/v1/${osrmProfile}/${coordsParam}?overview=full&geometries=geojson&steps=false`;
    const r = await fetchWithRetry(url, {
      headers: { "User-Agent": "TripsycTravelPlanner/1.0" },
    }, 10000, 1);
    if (r.ok) {
      const data = await r.json();
      const route = data && data.routes && data.routes[0];
      if (route && route.geometry && Array.isArray(route.geometry.coordinates)) {
        const geometry = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
        const legs = Array.isArray(route.legs)
          ? route.legs.map((leg) => ({
              distanceKm: Math.round((leg.distance / 1000) * 100) / 100,
              durationMin: Math.max(1, Math.round(leg.duration / 60)),
            }))
          : [];
        const result = {
          source: "osrm",
          profile,
          distanceKm: Math.round((route.distance / 1000) * 100) / 100,
          durationMin: Math.max(1, Math.round(route.duration / 60)),
          geometry,
          legs,
        };
        cacheSet(routeCache, cacheKey, result);
        return res.json(result);
      }
    }
  } catch (err) {
    // Fall back explicitly to Haversine estimate
  }

  let totalKm = 0;
  const legs = [];
  for (let i = 1; i < waypoints.length; i += 1) {
    const km = Math.round(haversineKm(waypoints[i - 1], waypoints[i]) * 1.18 * 100) / 100;
    totalKm += km;
    legs.push({
      distanceKm: km,
      durationMin: Math.max(1, Math.round((km / speedKmh) * 60)),
    });
  }
  return res.json({
    source: "estimate",
    profile,
    distanceKm: Math.round(totalKm * 100) / 100,
    durationMin: Math.max(1, Math.round((totalKm / speedKmh) * 60)),
    geometry: waypoints,
    legs,
    notice: "Live routing service was unreachable; showing estimated straight-line route distance and travel time.",
  });
});

// GET /api/command-centre/nearby?lat=...&lon=...&category=all|attractions|restaurants&radius=3500
router.get("/nearby", async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const category = ["all", "attractions", "restaurants"].includes(req.query.category)
    ? req.query.category
    : "all";
  const radius = Math.min(10000, Math.max(500, Number(req.query.radius) || 3500));

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: "Valid lat and lon parameters are required." });
  }

  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)},${category},${radius}`;
  const cached = cacheGet(nearbyCache, cacheKey, 30 * 60 * 1000);
  if (cached) return res.json({ ...cached, cached: true });

  const clauses = [];
  if (category === "all" || category === "attractions") {
    clauses.push(`node["tourism"~"^(attraction|museum|viewpoint|monument|gallery|zoo|theme_park)$"](around:${radius},${lat},${lon});`);
    clauses.push(`node["historic"~"^(monument|castle|ruins|memorial|fort|temple)$"](around:${radius},${lat},${lon});`);
  }
  if (category === "all" || category === "restaurants") {
    clauses.push(`node["amenity"~"^(restaurant|cafe|fast_food)$"](around:${radius},${lat},${lon});`);
  }

  const query = `[out:json][timeout:12];(${clauses.join("")});out body 40;`;
  try {
    const r = await fetchWithRetry(env.MAP_OVERPASS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "TripsycTravelPlanner/1.0",
      },
      body: `data=${encodeURIComponent(query)}`,
    }, 12000, 1);
    if (!r.ok) {
      return res.status(502).json({ error: "Nearby places service is temporarily busy. Please try again." });
    }
    const data = await r.json();
    const elements = Array.isArray(data && data.elements) ? data.elements : [];
    const seen = new Set();
    const places = [];
    for (const el of elements) {
      const tags = el.tags || {};
      const name = (tags.name || "").trim();
      if (!name || !Number.isFinite(el.lat) || !Number.isFinite(el.lon)) continue;
      const dedupeKey = name.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const isFood = Boolean(tags.amenity && /restaurant|cafe|fast_food/.test(tags.amenity));
      const addressParts = [tags["addr:street"], tags["addr:suburb"], tags["addr:city"]].filter(Boolean);
      places.push({
        id: String(el.id),
        name,
        category: isFood ? "restaurant" : "attraction",
        type: tags.amenity || tags.tourism || tags.historic || "place",
        lat: el.lat,
        lon: el.lon,
        cuisine: tags.cuisine ? String(tags.cuisine).replace(/;/g, ", ") : "",
        openingHours: tags.opening_hours || "",
        address: addressParts.join(", "),
        website: tags.website || tags["contact:website"] || "",
        phone: tags.phone || tags["contact:phone"] || "",
        distanceKm: Math.round(haversineKm([lat, lon], [el.lat, el.lon]) * 100) / 100,
        osmUrl: `https://www.openstreetmap.org/${el.type || "node"}/${el.id}`,
      });
    }
    places.sort((a, b) => a.distanceKm - b.distanceKm);
    const result = { places: places.slice(0, 28), source: "overpass" };
    cacheSet(nearbyCache, cacheKey, result);
    return res.json(result);
  } catch (err) {
    return res.status(502).json({ error: "Could not load nearby attractions and restaurants right now." });
  }
});

module.exports = router;
