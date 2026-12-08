const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const bcrypt = require("bcryptjs");
const prisma = require("../src/config/prisma");
const { estimateRouteDistanceKm } = require("../src/utils/distance");
const { ecoCalculateSchema, ecoActivitySchema } = require("../src/schemas/eco.schema");
const {
  EMISSION_FACTORS,
  calculateEmissions,
  getEcoAnalytics,
  createEcoActivity,
  deleteEcoActivity,
} = require("../src/services/eco.service");
const { buildGuidedOptions } = require("../src/services/planner.service");

test("eco schemas validate calculation and activity payloads for all 6 transport modes", () => {
  for (const mode of ["flight", "car", "bus", "train", "bicycle", "walking"]) {
    assert.equal(
      ecoCalculateSchema.safeParse({
        origin: "Chennai",
        destination: "Madurai",
        transportMode: mode,
        travellers: 2,
        roundTrip: true,
      }).success,
      true
    );
  }
  assert.equal(
    ecoCalculateSchema.safeParse({ transportMode: "train", travellers: 1 }).success,
    false
  );
  assert.equal(
    ecoActivitySchema.safeParse({
      title: "Chennai to Madurai",
      distanceKm: 497,
      transportMode: "train",
      travellers: 2,
      roundTrip: true,
    }).success,
    true
  );
});

test("distance utility computes distinct real route distances rather than a fixed 700 km", () => {
  const chennaiMadurai = estimateRouteDistanceKm("Chennai", "Madurai", {
    transportMode: "train",
    roundTrip: true,
  });
  const bengaluruMysuru = estimateRouteDistanceKm("Bengaluru", "Mysuru", {
    transportMode: "car",
    roundTrip: true,
  });
  const delhiGoa = estimateRouteDistanceKm("Delhi", "Goa", {
    transportMode: "flight",
    roundTrip: true,
  });

  assert.equal(chennaiMadurai.source, "haversine");
  assert.equal(bengaluruMysuru.source, "haversine");
  assert.equal(delhiGoa.source, "haversine");
  assert.notEqual(chennaiMadurai.distanceKm, 700);
  assert.ok(bengaluruMysuru.distanceKm < chennaiMadurai.distanceKm);
  assert.ok(chennaiMadurai.distanceKm < delhiGoa.distanceKm);
});

test("calculateEmissions scales with actual distance, transport mode, and travellers", () => {
  const trainOne = calculateEmissions({
    distanceKm: 500,
    transportMode: "train",
    travellers: 1,
    roundTrip: false,
  });
  const trainThree = calculateEmissions({
    distanceKm: 500,
    transportMode: "train",
    travellers: 3,
    roundTrip: false,
  });
  const flightOne = calculateEmissions({
    distanceKm: 500,
    transportMode: "flight",
    travellers: 1,
    roundTrip: false,
  });
  const bikeOne = calculateEmissions({
    distanceKm: 20,
    transportMode: "bicycle",
    travellers: 2,
    roundTrip: true,
  });
  const walkOne = calculateEmissions({
    distanceKm: 10,
    transportMode: "walking",
    travellers: 2,
    roundTrip: false,
  });

  assert.equal(trainOne.emissionsKg, Math.round(500 * EMISSION_FACTORS.train * 10) / 10);
  assert.equal(trainThree.emissionsKg, Math.round(500 * EMISSION_FACTORS.train * 3 * 10) / 10);
  assert.ok(trainOne.emissionsKg < flightOne.emissionsKg);
  assert.ok(trainOne.savedKg > 0);
  assert.equal(flightOne.savedKg, 0);
  assert.equal(bikeOne.emissionsKg, 0);
  assert.equal(walkOne.emissionsKg, 0);
  assert.equal(bikeOne.ecoScore, 100);
  assert.equal(walkOne.ecoScore, 100);
});

test("planner.service uses actual route distance instead of 700 km", () => {
  const shortTrip = buildGuidedOptions({
    scope: "India",
    country: "India",
    state: "Karnataka",
    startLocation: "Bengaluru",
    destination: "Mysuru",
    travelDate: "2027-02-10",
    days: 2,
    travellers: 2,
    budget: 8000,
    transport: "car",
    preferences: "",
  });
  const longTrip = buildGuidedOptions({
    scope: "India",
    country: "India",
    state: "Goa",
    startLocation: "Delhi",
    destination: "Goa",
    travelDate: "2027-02-10",
    days: 4,
    travellers: 2,
    budget: 25000,
    transport: "car",
    preferences: "",
  });

  assert.ok(shortTrip[0].estimatedCo2KgPerTraveller < longTrip[0].estimatedCo2KgPerTraveller);
  assert.ok(!shortTrip[0].notes.join(" ").includes("700 km"));
});

test("EcoActivity persistence and getEcoAnalytics work per user with real SQLite/Prisma data", async () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const user = await prisma.user.create({
    data: {
      name: "Eco Tester",
      email: `eco-${suffix}@example.com`,
      city: "Chennai",
      passwordHash: await bcrypt.hash("StrongPass123!", 10),
    },
  });
  const otherUser = await prisma.user.create({
    data: {
      name: "Other User",
      email: `eco-other-${suffix}@example.com`,
      city: "Mumbai",
      passwordHash: await bcrypt.hash("StrongPass123!", 10),
    },
  });

  try {
    // Empty user has zero fake analytics
    const emptyAnalytics = await getEcoAnalytics(user);
    assert.equal(emptyAnalytics.summary.totalEmissions, 0);
    assert.equal(emptyAnalytics.summary.score, 0);
    assert.equal(emptyAnalytics.tripEmissions.length, 0);
    assert.equal(emptyAnalytics.monthlyCarbon.length, 0);

    // Create a trip and log an eco activity for user
    const trip = await prisma.trip.create({
      data: {
        id: `eco-trip-${suffix}`,
        ownerId: user.id,
        name: "Madurai Heritage",
        country: "Chennai",
        destination: "Madurai",
        groupSize: 2,
        startDate: new Date("2026-12-15T00:00:00.000Z"),
        inviteCode: `ECO-${suffix.slice(0, 4).toUpperCase()}`,
      },
    });

    const activity = await createEcoActivity(user.id, {
      tripId: trip.id,
      title: "Chennai → Madurai",
      origin: "Chennai",
      destination: "Madurai",
      distanceKm: 497,
      transportMode: "train",
      travellers: 2,
      roundTrip: true,
      travelDate: "2026-12-15",
    });

    const populated = await getEcoAnalytics(user);
    assert.equal(populated.summary.tripCount, 1);
    assert.equal(populated.summary.activityCount, 1);
    assert.equal(populated.summary.totalEmissions, activity.emissionsKg);
    assert.equal(populated.summary.co2SavedKg, activity.savedKg);
    assert.ok(populated.summary.treesEquivalent > 0);
    assert.ok(populated.summary.score > 50);
    assert.equal(populated.monthlyCarbon.length, 1);
    assert.equal(populated.tripEmissions[0].tripId, trip.id);

    // User isolation: otherUser sees nothing
    const otherAnalytics = await getEcoAnalytics(otherUser);
    assert.equal(otherAnalytics.summary.totalEmissions, 0);
    assert.equal(otherAnalytics.tripEmissions.length, 0);

    // Delete activity
    await deleteEcoActivity(user.id, activity.id);
    const afterDelete = await getEcoAnalytics(user);
    assert.equal(afterDelete.summary.activityCount, 0);
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: [user.id, otherUser.id] } } });
  }
});
