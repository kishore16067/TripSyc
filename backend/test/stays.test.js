const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, test } = require("node:test");

const prisma = require("../src/config/prisma");
const {
  STAY_CATEGORIES,
  searchStaysQuerySchema,
  saveStaySchema,
  reviewSchema,
} = require("../src/schemas/stay.schema");
const { calculateNights, searchStays } = require("../src/services/stays.service");
const staysController = require("../src/controllers/stays.controller");
const { getState, saveState } = require("../src/services/state.service");

const createdUserIds = [];

function mockRes() {
  return {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.payload = body;
      return this;
    },
  };
}

after(async () => {
  if (createdUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
});

test("calculateNights computes exact night count and rejects reversed dates", () => {
  assert.equal(calculateNights("2026-12-10", "2026-12-12"), 2);
  assert.equal(calculateNights("2026-12-10", "2026-12-10"), 1);
  assert.throws(() => calculateNights("2026-12-12", "2026-12-10"), /Check-out date/);
});

test("stay schemas validate search, save, and review payloads", () => {
  assert.equal(
    searchStaysQuerySchema.safeParse({
      destination: "Goa",
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      adults: "2",
      rooms: "1",
      budget: "3500",
    }).success,
    true
  );
  assert.equal(searchStaysQuerySchema.safeParse({ destination: "" }).success, false);
  assert.equal(
    saveStaySchema.safeParse({
      tripId: "trip-1",
      externalId: "stay-1",
      name: "Sample Hotel",
      pricePerNight: 2500,
      nights: 2,
    }).success,
    true
  );
  assert.equal(reviewSchema.safeParse({ rating: 6 }).success, false);
  assert.equal(reviewSchema.safeParse({ rating: 5, comment: "Clean rooms" }).success, true);
});

test("searchStays supports multiple destinations across India and computes totalPrice = pricePerNight * nights", async () => {
  const destinations = ["Kodaikanal", "Jaipur", "Goa"];
  for (const dest of destinations) {
    const result = await searchStays({
      destination: dest,
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      adults: 2,
      rooms: 1,
      budget: 4000,
    });
    assert.equal(result.query.nights, 2);
    assert.equal(result.query.destination, dest);
    assert.ok(result.stays.length >= 6);

    const categories = new Set(result.stays.map((s) => s.category));
    for (const cat of STAY_CATEGORIES) {
      assert.equal(categories.has(cat), true, `Missing category ${cat} for ${dest}`);
    }

    for (const stay of result.stays) {
      assert.equal(stay.totalPrice, Math.round(stay.pricePerNight * 2 * 100) / 100);
      assert.equal(stay.priceEstimated, true);
      assert.ok(stay.bookingLinks && stay.bookingLinks.bookingCom);
      assert.ok(stay.nearbyAttraction);
      assert.ok(Array.isArray(stay.facilities));
    }
  }
});

test("Madurai stay search keeps two-night totals correct at low and high budgets", async () => {
  for (const budget of [1000, 10000]) {
    const result = await searchStays({
      destination: "Madurai",
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      adults: 2,
      rooms: 1,
      budget,
    });
    assert.equal(result.query.destination, "Madurai");
    assert.equal(result.query.nights, 2);
    assert.equal(result.query.budgetPerNight, budget);
    assert.ok(result.stays.length > 0);
    for (const stay of result.stays) {
      assert.equal(stay.totalPrice, Math.round(stay.pricePerNight * 2 * 100) / 100);
    }
  }
});

test("saved stays and reviews persist in SQLite, link to TripTravelDetail, and appear in getState", async () => {
  const uid = crypto.randomUUID();
  const tripId = "test-trip-" + uid.slice(0, 8);
  const email = `staytest-${uid.slice(0, 8)}@example.test`;
  const user = await prisma.user.create({
    data: {
      id: uid,
      name: "Stay Tester",
      email,
      passwordHash: "$2b$12$placeholderhashvalueplaceholderhashvalueplace",
    },
  });
  createdUserIds.push(user.id);

  await prisma.trip.create({
    data: {
      id: tripId,
      ownerId: user.id,
      name: "Hills Getaway",
      destination: "Kodaikanal",
      inviteCode: "STAY-" + Math.floor(1000 + Math.random() * 9000),
    },
  });

  const stayId = "test-stay-" + uid.slice(0, 8);

  // Create review
  const revRes = mockRes();
  await staysController.createReview(
    {
      params: { stayId },
      user,
      validatedBody: {
        stayName: "Hotel Kodaikanal Central",
        destination: "Kodaikanal",
        rating: 5,
        comment: "Great view near Coaker's Walk",
      },
    },
    revRes
  );
  assert.equal(revRes.statusCode, 201);
  assert.equal(revRes.payload.rating, 5);
  assert.equal(revRes.payload.reviewCount, 1);

  // Save stay to trip
  const saveRes = mockRes();
  await staysController.saveStay(
    {
      user,
      validatedBody: {
        tripId,
        externalId: stayId,
        name: "Hotel Kodaikanal Central",
        category: "3-Star Hotels",
        destination: "Kodaikanal",
        address: "Main Market Road, Kodaikanal, Tamil Nadu, India",
        imageUrl: "assets/stays/threestar.svg",
        pricePerNight: 3200,
        nights: 2,
        adults: 2,
        rooms: 1,
        currency: "INR",
        rating: 5,
        reviewCount: 1,
        facilities: ["Wi-Fi", "Breakfast", "Parking"],
        nearbyAttraction: "Coaker's Walk",
        distanceKm: 1.2,
        phone: "",
        website: "",
        bookingUrl: "https://www.booking.com/searchresults.html?ss=Hotel+Kodaikanal",
        checkIn: "2026-12-10",
        checkOut: "2026-12-12",
        sourceType: "estimated",
        notes: "Window room",
      },
    },
    saveRes
  );
  assert.equal(saveRes.statusCode, 201);
  assert.equal(saveRes.payload.stay.totalPrice, 6400);
  assert.equal(saveRes.payload.travelDetail.type, "accommodation");
  assert.equal(saveRes.payload.travelDetail.amount, 6400);

  const stayExpenseId = `stay-expense-${saveRes.payload.stay.id}`;
  let stayExpense = await prisma.expense.findUnique({
    where: { id: stayExpenseId },
    include: { shares: true },
  });
  assert.equal(Number(stayExpense.amount), 6400);
  assert.equal(stayExpense.category, "accommodation");
  assert.equal(stayExpense.paidBy, user.name);
  assert.equal(stayExpense.shares.reduce((sum, share) => sum + Number(share.amount), 0), 6400);

  // Verify getState returns savedStays and travelDetails
  const state = await getState({ id: user.id, name: user.name, email: user.email, city: "" });
  assert.equal(state.trips.length, 1);
  assert.equal(state.trips[0].savedStays.length, 1);
  assert.equal(state.trips[0].savedStays[0].totalPrice, 6400);
  assert.equal(state.trips[0].travelDetails.length, 1);
  assert.equal(state.trips[0].expenses.length, 1);
  assert.equal(state.trips[0].expenses[0].isStayExpense, true);

  // Replacing trip state must retain server-managed stay details and expense.
  await saveState(user, { trips: state.trips, current: state.current });
  const afterStateSync = await getState({ id: user.id, name: user.name, email: user.email, city: "" });
  assert.equal(afterStateSync.trips[0].travelDetails.length, 1);
  assert.equal(afterStateSync.trips[0].expenses.length, 1);

  // List saved stays via controller
  const listRes = mockRes();
  await staysController.listSaved({ user, query: { tripId } }, listRes);
  assert.equal(listRes.payload.stays.length, 1);

  // Remove saved stay via controller and verify travelDetail cleanup
  const delRes = mockRes();
  await staysController.removeSaved(
    { user, params: { savedStayId: saveRes.payload.stay.id } },
    delRes
  );
  assert.equal(delRes.payload.success, true);

  const afterState = await getState({ id: user.id, name: user.name, email: user.email, city: "" });
  assert.equal(afterState.trips[0].savedStays.length, 0);
  assert.equal(afterState.trips[0].travelDetails.length, 0);
  assert.equal(afterState.trips[0].expenses.length, 0);
});
