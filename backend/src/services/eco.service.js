const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");
const { estimateRouteDistanceKm } = require("../utils/distance");

// Kg CO2e per passenger-kilometre (DEFRA / IPCC-aligned indicative factors)
const EMISSION_FACTORS = {
  flight: 0.195,
  car: 0.12,
  bus: 0.068,
  train: 0.035,
  bicycle: 0,
  walking: 0,
  mixed: 0.085,
  other: 0.09,
};

const MODE_LABELS = {
  flight: "Flight",
  car: "Car",
  bus: "Bus / Coach",
  train: "Train",
  bicycle: "Bicycle",
  walking: "Walking",
  mixed: "Mixed",
  other: "Other",
};

const KG_CO2_PER_TREE_YEAR = 21.77;

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function getEmissionFactor(mode) {
  const key = String(mode || "other").toLowerCase();
  return Object.prototype.hasOwnProperty.call(EMISSION_FACTORS, key) ? EMISSION_FACTORS[key] : EMISSION_FACTORS.other;
}

function computeEcoScore(mode, factor) {
  const normalized = String(mode || "").toLowerCase();
  if (normalized === "walking" || normalized === "bicycle" || factor === 0) return 100;
  if (normalized === "flight") return 15;
  const ratio = 1 - factor / EMISSION_FACTORS.flight;
  return Math.max(10, Math.min(99, Math.round(ratio * 100)));
}

function calculateEmissions({
  origin = "",
  destination = "",
  distanceKm = 0,
  transportMode = "train",
  travellers = 1,
  roundTrip = true,
  scope = "",
}) {
  const mode = String(transportMode || "train").toLowerCase();
  const count = Math.max(1, Math.round(Number(travellers) || 1));
  let oneWayKm = Number(distanceKm) > 0 ? Number(distanceKm) : 0;
  let distanceSource = "user-input";

  if (!oneWayKm) {
    const estimated = estimateRouteDistanceKm(origin, destination, {
      transportMode: mode,
      scope,
      roundTrip: false,
    });
    oneWayKm = estimated.oneWayKm;
    distanceSource = estimated.source;
  }

  const effectiveDistanceKm = round1(roundTrip ? oneWayKm * 2 : oneWayKm);
  const factor = getEmissionFactor(mode);
  const perTravellerKg = round1(effectiveDistanceKm * factor);
  const emissionsKg = round1(effectiveDistanceKm * factor * count);
  const baselineFlightKg = round1(effectiveDistanceKm * EMISSION_FACTORS.flight * count);
  const savedKg = round1(Math.max(0, baselineFlightKg - emissionsKg));
  const treesEquivalent = round1(emissionsKg / KG_CO2_PER_TREE_YEAR);
  const treesSavedEquivalent = round1(savedKg / KG_CO2_PER_TREE_YEAR);
  const ecoScore = computeEcoScore(mode, factor);

  return {
    origin,
    destination,
    distanceKm: round1(oneWayKm),
    effectiveDistanceKm,
    roundTrip: Boolean(roundTrip),
    transportMode: mode,
    transportLabel: MODE_LABELS[mode] || mode,
    travellers: count,
    emissionFactor: factor,
    perTravellerKg,
    emissionsKg,
    baselineFlightKg,
    savedKg,
    treesEquivalent,
    treesSavedEquivalent,
    ecoScore,
    distanceSource,
  };
}

function inferModeFromText(text) {
  const value = String(text || "").toLowerCase();
  if (/flight|air|fly|airline|indigo|air india|spicejet|vistara|akasa/.test(value)) return "flight";
  if (/train|rail|express|rajdhani|shatabdi|vande bharat|metro/.test(value)) return "train";
  if (/bus|coach|volvo|ksrtc|tnstc|msrtc/.test(value)) return "bus";
  if (/bicycle|cycle|bike/.test(value)) return "bicycle";
  if (/walk|trek|hike|foot/.test(value)) return "walking";
  if (/car|cab|taxi|uber|ola|drive|suv|sedan/.test(value)) return "car";
  return "mixed";
}

function formatMonthKey(dateInput) {
  const date = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth();
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return {
    yearMonth: `${year}-${String(monthIndex + 1).padStart(2, "0")}`,
    month: monthNames[monthIndex],
  };
}

function deriveTripEcoRecord(trip, userCity) {
  let planner = null;
  if (trip.plannerData) {
    try {
      planner = JSON.parse(trip.plannerData);
    } catch {
      planner = null;
    }
  }

  const transportDetails = (trip.travelDetails || []).filter((d) => d.type === "transport");
  const travellers = Math.max(1, Number(trip.groupSize) || 1);

  if (transportDetails.length > 0) {
    let totalEmissions = 0;
    let totalBaseline = 0;
    let totalDistance = 0;
    let weightedScore = 0;
    const modes = new Set();

    for (const detail of transportDetails) {
      const origin = detail.from || trip.country || userCity || "";
      const dest = detail.to || trip.destination || "";
      const mode = inferModeFromText(`${detail.title} ${detail.provider} ${detail.notes}`);
      modes.add(mode);
      const calc = calculateEmissions({
        origin,
        destination: dest,
        transportMode: mode,
        travellers,
        roundTrip: false,
      });
      totalEmissions += calc.emissionsKg;
      totalBaseline += calc.baselineFlightKg;
      totalDistance += calc.effectiveDistanceKm;
      weightedScore += calc.ecoScore * calc.effectiveDistanceKm;
    }

    const avgScore = totalDistance > 0 ? Math.round(weightedScore / totalDistance) : 50;
    const primaryMode = modes.size === 1 ? [...modes][0] : "mixed";
    return {
      tripId: trip.id,
      tripName: trip.name,
      origin: trip.country || userCity || "Origin",
      destination: trip.destination || trip.name,
      distanceKm: round1(totalDistance),
      transportMode: primaryMode,
      transportLabel: MODE_LABELS[primaryMode] || "Mixed",
      travellers,
      emissionsKg: round1(totalEmissions),
      baselineFlightKg: round1(totalBaseline),
      savedKg: round1(Math.max(0, totalBaseline - totalEmissions)),
      ecoScore: avgScore,
      date: (trip.startDate || trip.createdAt).toISOString(),
      source: "travel-details",
    };
  }

  if (planner && planner.inputs) {
    const inputs = planner.inputs;
    const mode = inputs.transport || "mixed";
    const calc = calculateEmissions({
      origin: inputs.startLocation || trip.country || userCity || "",
      destination: inputs.destination || trip.destination || "",
      transportMode: mode,
      travellers: inputs.travellers || travellers,
      roundTrip: true,
      scope: inputs.scope || "",
    });
    return {
      tripId: trip.id,
      tripName: trip.name,
      origin: calc.origin || "Origin",
      destination: calc.destination || trip.name,
      distanceKm: calc.effectiveDistanceKm,
      transportMode: calc.transportMode,
      transportLabel: calc.transportLabel,
      travellers: calc.travellers,
      emissionsKg: calc.emissionsKg,
      baselineFlightKg: calc.baselineFlightKg,
      savedKg: calc.savedKg,
      ecoScore: calc.ecoScore,
      date: (trip.startDate || trip.createdAt).toISOString(),
      source: "planner",
    };
  }

  if (!trip.destination) return null;

  const origin = trip.country && trip.country.toLowerCase() !== "india"
    ? trip.country
    : (userCity || trip.country || "India");
  const calc = calculateEmissions({
    origin,
    destination: trip.destination,
    transportMode: "train",
    travellers,
    roundTrip: true,
  });

  return {
    tripId: trip.id,
    tripName: trip.name,
    origin: origin || "Origin",
    destination: trip.destination,
    distanceKm: calc.effectiveDistanceKm,
    transportMode: calc.transportMode,
    transportLabel: calc.transportLabel,
    travellers: calc.travellers,
    emissionsKg: calc.emissionsKg,
    baselineFlightKg: calc.baselineFlightKg,
    savedKg: calc.savedKg,
    ecoScore: calc.ecoScore,
    date: (trip.startDate || trip.createdAt).toISOString(),
    source: "trip-route",
  };
}

async function getEcoAnalytics(user) {
  const [activities, trips] = await Promise.all([
    prisma.ecoActivity.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.trip.findMany({
      where: {
        OR: [
          { ownerId: user.id },
          { members: { some: { userId: user.id, status: "active" } } },
        ],
      },
      include: {
        travelDetails: { where: { type: "transport" } },
      },
      orderBy: { startDate: "asc" },
    }),
  ]);

  const activitiesByTrip = new Map();
  for (const act of activities) {
    if (!act.tripId) continue;
    if (!activitiesByTrip.has(act.tripId)) activitiesByTrip.set(act.tripId, []);
    activitiesByTrip.get(act.tripId).push(act);
  }

  const tripEmissions = [];
  const monthlyMap = new Map();
  const modeMap = new Map();

  function addToRollups(entry, dateValue) {
    const monthInfo = formatMonthKey(dateValue);
    if (monthInfo) {
      const existing = monthlyMap.get(monthInfo.yearMonth) || {
        yearMonth: monthInfo.yearMonth,
        month: monthInfo.month,
        emissionsKg: 0,
        savedKg: 0,
      };
      existing.emissionsKg = round1(existing.emissionsKg + entry.emissionsKg);
      existing.savedKg = round1(existing.savedKg + entry.savedKg);
      monthlyMap.set(monthInfo.yearMonth, existing);
    }

    const modeKey = entry.transportMode || "other";
    const modeRow = modeMap.get(modeKey) || {
      mode: modeKey,
      label: MODE_LABELS[modeKey] || modeKey,
      emissionsKg: 0,
      distanceKm: 0,
      count: 0,
    };
    modeRow.emissionsKg = round1(modeRow.emissionsKg + entry.emissionsKg);
    modeRow.distanceKm = round1(modeRow.distanceKm + entry.distanceKm);
    modeRow.count += 1;
    modeMap.set(modeKey, modeRow);
  }

  // 1. Process trips (use logged EcoActivities for that trip if present, else derive from trip route/planner/details)
  for (const trip of trips) {
    const logged = activitiesByTrip.get(trip.id);
    if (logged && logged.length > 0) {
      let emissionsKg = 0;
      let baselineFlightKg = 0;
      let savedKg = 0;
      let distanceKm = 0;
      let scoreWeighted = 0;
      for (const act of logged) {
        const effDist = act.roundTrip ? act.distanceKm * 2 : act.distanceKm;
        emissionsKg += act.emissionsKg;
        baselineFlightKg += act.baselineFlightKg;
        savedKg += act.savedKg;
        distanceKm += effDist;
        scoreWeighted += act.ecoScore * Math.max(1, effDist);
        addToRollups(
          {
            transportMode: act.transportMode,
            emissionsKg: act.emissionsKg,
            savedKg: act.savedKg,
            distanceKm: effDist,
          },
          act.travelDate || trip.startDate || act.createdAt
        );
      }
      const primaryMode = logged.length === 1 ? logged[0].transportMode : "mixed";
      tripEmissions.push({
        tripId: trip.id,
        tripName: trip.name,
        origin: logged[0].origin || trip.country || user.city || "Origin",
        destination: trip.destination || logged[0].destination || trip.name,
        distanceKm: round1(distanceKm),
        transportMode: primaryMode,
        transportLabel: MODE_LABELS[primaryMode] || "Mixed",
        travellers: logged[0].travellers || trip.groupSize || 1,
        emissionsKg: round1(emissionsKg),
        baselineFlightKg: round1(baselineFlightKg),
        savedKg: round1(savedKg),
        ecoScore: distanceKm > 0 ? Math.round(scoreWeighted / distanceKm) : logged[0].ecoScore,
        date: (trip.startDate || trip.createdAt).toISOString(),
        source: "logged-activity",
      });
    } else {
      const derived = deriveTripEcoRecord(trip, user.city);
      if (derived) {
        tripEmissions.push(derived);
        addToRollups(derived, derived.date);
      }
    }
  }

  // 2. Process standalone EcoActivities (not attached to a trip)
  for (const act of activities) {
    if (act.tripId && trips.some((t) => t.id === act.tripId)) continue;
    const effDist = act.roundTrip ? act.distanceKm * 2 : act.distanceKm;
    const entry = {
      tripId: act.tripId || null,
      tripName: act.title,
      origin: act.origin || "Origin",
      destination: act.destination || act.title,
      distanceKm: round1(effDist),
      transportMode: act.transportMode,
      transportLabel: MODE_LABELS[act.transportMode] || act.transportMode,
      travellers: act.travellers,
      emissionsKg: round1(act.emissionsKg),
      baselineFlightKg: round1(act.baselineFlightKg),
      savedKg: round1(act.savedKg),
      ecoScore: act.ecoScore,
      date: (act.travelDate || act.createdAt).toISOString(),
      source: "calculator",
    };
    tripEmissions.push(entry);
    addToRollups(entry, entry.date);
  }

  const totalEmissions = round1(tripEmissions.reduce((sum, item) => sum + item.emissionsKg, 0));
  const baselineFlightKg = round1(tripEmissions.reduce((sum, item) => sum + item.baselineFlightKg, 0));
  const co2SavedKg = round1(tripEmissions.reduce((sum, item) => sum + item.savedKg, 0));
  const totalDistanceKm = round1(tripEmissions.reduce((sum, item) => sum + item.distanceKm, 0));
  const treesEquivalent = round1(totalEmissions / KG_CO2_PER_TREE_YEAR);
  const treesSavedEquivalent = round1(co2SavedKg / KG_CO2_PER_TREE_YEAR);
  const score = tripEmissions.length
    ? Math.round(
        tripEmissions.reduce((sum, item) => sum + item.ecoScore * Math.max(1, item.distanceKm), 0) /
          Math.max(1, tripEmissions.reduce((sum, item) => sum + Math.max(1, item.distanceKm), 0))
      )
    : 0;

  const monthlyCarbon = Array.from(monthlyMap.values())
    .sort((a, b) => a.yearMonth.localeCompare(b.yearMonth))
    .slice(-6);

  const modeBreakdown = Array.from(modeMap.values()).sort((a, b) => b.emissionsKg - a.emissionsKg);

  return {
    summary: {
      totalEmissions,
      baselineFlightKg,
      co2SavedKg,
      treesEquivalent,
      treesSavedEquivalent,
      score,
      totalDistanceKm,
      tripCount: tripEmissions.length,
      activityCount: activities.length,
    },
    tripEmissions,
    monthlyCarbon,
    modeBreakdown,
    activities: activities.map((act) => ({
      id: act.id,
      tripId: act.tripId,
      title: act.title,
      origin: act.origin,
      destination: act.destination,
      distanceKm: act.distanceKm,
      effectiveDistanceKm: round1(act.roundTrip ? act.distanceKm * 2 : act.distanceKm),
      transportMode: act.transportMode,
      transportLabel: MODE_LABELS[act.transportMode] || act.transportMode,
      travellers: act.travellers,
      roundTrip: act.roundTrip,
      emissionsKg: act.emissionsKg,
      baselineFlightKg: act.baselineFlightKg,
      savedKg: act.savedKg,
      ecoScore: act.ecoScore,
      travelDate: act.travelDate ? act.travelDate.toISOString().slice(0, 10) : "",
      createdAt: act.createdAt.toISOString(),
    })),
    emissionFactors: EMISSION_FACTORS,
  };
}

async function createEcoActivity(userId, input) {
  if (input.tripId) {
    const trip = await prisma.trip.findFirst({
      where: {
        id: input.tripId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId, status: "active" } } },
        ],
      },
      select: { id: true },
    });
    if (!trip) throw new HttpError(404, "Selected trip was not found.");
  }

  const calc = calculateEmissions({
    origin: input.origin,
    destination: input.destination,
    distanceKm: input.distanceKm,
    transportMode: input.transportMode,
    travellers: input.travellers,
    roundTrip: input.roundTrip,
  });

  const parsedDate = input.travelDate ? new Date(input.travelDate) : null;
  const travelDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

  const created = await prisma.ecoActivity.create({
    data: {
      userId,
      tripId: input.tripId || null,
      title: input.title,
      origin: input.origin || "",
      destination: input.destination || "",
      distanceKm: calc.distanceKm,
      transportMode: calc.transportMode,
      travellers: calc.travellers,
      roundTrip: calc.roundTrip,
      emissionsKg: calc.emissionsKg,
      baselineFlightKg: calc.baselineFlightKg,
      savedKg: calc.savedKg,
      ecoScore: calc.ecoScore,
      travelDate,
    },
  });

  return {
    id: created.id,
    tripId: created.tripId,
    title: created.title,
    origin: created.origin,
    destination: created.destination,
    distanceKm: created.distanceKm,
    effectiveDistanceKm: calc.effectiveDistanceKm,
    transportMode: created.transportMode,
    transportLabel: calc.transportLabel,
    travellers: created.travellers,
    roundTrip: created.roundTrip,
    emissionsKg: created.emissionsKg,
    baselineFlightKg: created.baselineFlightKg,
    savedKg: created.savedKg,
    ecoScore: created.ecoScore,
    travelDate: created.travelDate ? created.travelDate.toISOString().slice(0, 10) : "",
    createdAt: created.createdAt.toISOString(),
  };
}

async function deleteEcoActivity(userId, activityId) {
  const result = await prisma.ecoActivity.deleteMany({
    where: { id: activityId, userId },
  });
  if (!result.count) throw new HttpError(404, "Eco activity not found.");
  return { success: true };
}

module.exports = {
  EMISSION_FACTORS,
  MODE_LABELS,
  KG_CO2_PER_TREE_YEAR,
  calculateEmissions,
  getEcoAnalytics,
  createEcoActivity,
  deleteEcoActivity,
};
