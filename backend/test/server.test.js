const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");

process.env.NODE_ENV = "test";
process.env.PORT = "0";
process.env.CORS_ORIGINS = "http://127.0.0.1";

const app = require("../src/app");
const prisma = require("../src/config/prisma");
const { hashPassword, verifyPassword } = require("../src/controllers/auth.controller");
const { registerSchema } = require("../src/schemas/auth.schema");
const { stateSchema } = require("../src/schemas/state.schema");
const { createSessionToken, hashSessionToken } = require("../src/utils/session-token");
const { plannerRequestSchema } = require("../src/schemas/planner.schema");
const { buildGuidedOptions } = require("../src/services/planner.service");
const env = require("../src/config/env");

let server;
let baseUrl;
const createdUserIds = [];

async function request(route, options) {
  const response = await fetch(baseUrl + route, options);
  return { response, body: await response.json() };
}

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  if (server && server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

test("health endpoint works without opening a database connection", async () => {
  const { response, body } = await request("/api/health");
  assert.equal(response.status, 200);
  assert.equal(body.service, "Tripsyc API");
});

test("registration validates email, name, and bcrypt-compatible passwords before database access", async () => {
  const { response, body } = await request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "A", email: "not-an-email", password: "short" }),
  });
  assert.equal(response.status, 400);
  assert.equal(body.error, "Request validation failed.");
  assert.ok(Array.isArray(body.details));
  assert.equal(response.headers.get("set-cookie"), null);

  const overlongUtf8Password = "😀".repeat(19) + "a";
  assert.equal(registerSchema.safeParse({
    name: "Test Traveler",
    email: "traveler@example.test",
    password: overlongUtf8Password,
  }).success, false);
});

test("smart planner generation requires an authenticated session", async () => {
  const { response, body } = await request("/api/planner/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(response.status, 401);
  assert.ok(body.error);
});

test("dashboard pages serve and authenticated stay and memory integrations persist", async () => {
  for (const page of ["dashboard.html", "explore.html", "stays.html", "memories.html", "profile.html"]) {
    const response = await fetch(baseUrl + "/" + page);
    assert.equal(response.status, 200, `${page} should be served`);
    const html = await response.text();
    for (const item of ["My Trips", "Smart Planner", "Explore", "Find Stays", "Memories", "Logout"]) {
      assert.ok(html.includes(`>${item}</a>`), `${page} should include ${item} navigation`);
    }
    assert.ok(!html.includes(">Profile</a>"), `${page} should not show the removed empty Profile navigation`);
  }

  const userEmail = `integration-${Date.now()}@example.test`;
  const tripId = `integration-trip-${Date.now()}`;
  const password = "IntegrationPassword123!";
  const registration = await request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Integration Traveler",
      email: userEmail,
      password,
      state: {
        current: tripId,
        trips: [{
          id: tripId,
          name: "Goa Weekend",
          from: "India",
          to: "Goa",
          start: "2026-12-10",
          end: "2026-12-12",
          size: 2,
          budget: 25000,
          crew: [],
          stops: [],
          ideas: [],
          polls: [],
          expenses: [{
            id: "manual-train-expense",
            what: "Train tickets",
            amount: 1500,
            paidBy: "Integration Traveler",
            category: "transport",
            at: Date.now(),
            shares: { "Integration Traveler": 1500 },
          }],
          packing: [],
          tasks: [],
          announcements: [],
          checks: {},
          travelDetails: [],
        }],
      },
    }),
  });
  assert.equal(registration.response.status, 201);
  createdUserIds.push(registration.body.user.id);

  const wrongLogin = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: registration.response.headers.get("set-cookie").split(";")[0] },
    body: JSON.stringify({ email: userEmail, password: "IncorrectPassword123!" }),
  });
  assert.equal(wrongLogin.response.status, 401);
  assert.equal(wrongLogin.body.error, "Incorrect email or password. Please try again.");
  assert.equal(wrongLogin.response.headers.get("set-cookie"), null);

  const login = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: userEmail, password }),
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.user.email, userEmail);
  const cookie = login.response.headers.get("set-cookie").split(";")[0];

  const plannerInput = plannerRequestSchema.parse({
    scope: "India", country: "India", state: "Tamil Nadu", startLocation: "Chennai",
    destination: "Madurai", travelDate: "2027-01-15", days: 2, travellers: 2,
    budget: 12000, transport: "train", preferences: "heritage, local food",
  });
  const configuredAIKey = env.AI_PROVIDER_API_KEY;
  let plannerResponse;
  try {
    env.AI_PROVIDER_API_KEY = "";
    plannerResponse = await request("/api/planner/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(plannerInput),
    });
  } finally {
    env.AI_PROVIDER_API_KEY = configuredAIKey;
  }
  assert.equal(plannerResponse.response.status, 200);
  assert.equal(plannerResponse.body.source, "guided");
  assert.deepEqual(plannerResponse.body.options.map((option) => option.id), ["budget", "luxury", "eco"]);
  const plannerOption = buildGuidedOptions(plannerInput)[0];
  const plannerTripId = `planner-trip-${Date.now()}`;
  const plannerTrip = await request("/api/trips", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      id: plannerTripId, name: "Madurai smart plan", from: "Chennai", to: "Madurai",
      start: "2027-01-15", end: "2027-01-16", size: 2, tier: "backpacker",
      budget: plannerOption.estimatedTotal, moods: [], crew: [], stops: [], ideas: [], polls: [],
      expenses: [], packing: [], tasks: [], announcements: [], checks: {}, travelDetails: [],
      plannerPlan: { inputs: plannerInput, selectedOption: plannerOption, source: "guided", notice: "Guided estimate." },
    }),
  });
  assert.equal(plannerTrip.response.status, 201);
  assert.equal(plannerTrip.body.trip.plannerPlan.selectedOption.id, "budget");

  const savedStay = await request("/api/stays/saved", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      tripId,
      externalId: `integration-stay-${Date.now()}`,
      name: "Goa Guesthouse",
      category: "Homestays",
      destination: "Goa",
      address: "Candolim, Goa",
      pricePerNight: 2800,
      nights: 2,
      adults: 2,
      rooms: 1,
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
    }),
  });
  assert.equal(savedStay.response.status, 201);
  assert.equal(savedStay.body.stay.totalPrice, 5600);

  const album = await request("/api/memories/albums", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Goa Weekend Memories", destination: "Goa", tripId }),
  });
  assert.equal(album.response.status, 201);
  assert.equal(album.body.album.tripName, "Goa Weekend");
  assert.equal(album.body.album.destination, "Goa");

  const state = await request("/api/state", { headers: { Cookie: cookie } });
  assert.equal(state.response.status, 200);
  const savedTrip = state.body.trips.find((trip) => trip.id === tripId);
  const savedPlannerTrip = state.body.trips.find((trip) => trip.id === plannerTripId);
  assert.equal(savedPlannerTrip.plannerPlan.selectedOption.title, "Budget-friendly");
  assert.equal(savedTrip.savedStays.length, 1);
  assert.equal(savedTrip.expenses.length, 2);
  assert.ok(savedTrip.expenses.some((expense) => expense.amount === 1500 && expense.what === "Train tickets"));
  assert.ok(savedTrip.expenses.some((expense) => expense.amount === 5600 && expense.category === "accommodation"));

  const profile = await request("/api/profile", { headers: { Cookie: cookie } });
  assert.equal(profile.response.status, 200);
  assert.equal(profile.body.user.email, userEmail);
  const changedProfile = await request("/api/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Integration Traveler", city: "Madurai" }),
  });
  assert.equal(changedProfile.response.status, 200);
  assert.equal(changedProfile.body.user.city, "Madurai");

  const form = new FormData();
  form.append("albumId", album.body.album.id);
  form.append("destination", "Goa");
  form.append("files", new Blob(["photo bytes"], { type: "image/jpeg" }), "beach.jpg");
  form.append("files", new Blob(["video bytes"], { type: "video/mp4" }), "waves.mp4");
  const upload = await fetch(baseUrl + "/api/memories", {
    method: "POST",
    headers: { Cookie: cookie },
    body: form,
  });
  const uploadBody = await upload.json();
  assert.equal(upload.status, 201);
  assert.deepEqual(uploadBody.memories.map((memory) => memory.mediaType).sort(), ["photo", "video"]);
  assert.ok(uploadBody.memories.every((memory) => memory.albumId === album.body.album.id));

  const photo = uploadBody.memories.find((memory) => memory.mediaType === "photo");
  const editedMemory = await request(`/api/memories/${photo.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ caption: "Sunset at the beach" }),
  });
  assert.equal(editedMemory.response.status, 200);
  assert.equal(editedMemory.body.memory.caption, "Sunset at the beach");

  const media = await fetch(baseUrl + photo.mediaUrl, { headers: { Cookie: cookie } });
  assert.equal(media.status, 200);
  assert.equal(await media.text(), "photo bytes");

  const secondEmail = `isolation-${Date.now()}@example.test`;
  const secondRegistration = await request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Other Traveler", email: secondEmail, password }),
  });
  assert.equal(secondRegistration.response.status, 201);
  createdUserIds.push(secondRegistration.body.user.id);
  const secondCookie = secondRegistration.response.headers.get("set-cookie").split(";")[0];
  const otherMemories = await request("/api/memories", { headers: { Cookie: secondCookie } });
  assert.equal(otherMemories.response.status, 200);
  assert.equal(otherMemories.body.memories.length, 0);
  const crossUserMedia = await fetch(baseUrl + photo.mediaUrl, { headers: { Cookie: secondCookie } });
  assert.equal(crossUserMedia.status, 404);

  const logout = await request("/api/auth/logout", { method: "POST", headers: { Cookie: cookie } });
  assert.equal(logout.response.status, 200);
  assert.equal(logout.body.success, true);
  const expiredSession = await request("/api/auth/me", { headers: { Cookie: cookie } });
  assert.equal(expiredSession.response.status, 401);

  const relogin = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: userEmail, password }),
  });
  assert.equal(relogin.response.status, 200);
  const reloginCookie = relogin.response.headers.get("set-cookie").split(";")[0];
  const persistedMemories = await request("/api/memories", { headers: { Cookie: reloginCookie } });
  assert.equal(persistedMemories.body.memories.length, 2);
  assert.ok(persistedMemories.body.memories.some((memory) => memory.caption === "Sunset at the beach"));
  const reloginState = await request("/api/state", { headers: { Cookie: reloginCookie } });
  const reloginTrip = reloginState.body.trips.find((trip) => trip.id === tripId);
  assert.equal(reloginTrip.expenses.length, 2);
  assert.ok(reloginTrip.expenses.some((expense) => expense.amount === 1500 && expense.what === "Train tickets"));
  assert.ok(reloginTrip.expenses.some((expense) => expense.amount === 5600 && expense.category === "accommodation"));

  for (const memory of persistedMemories.body.memories) {
    const deleted = await request(`/api/memories/${memory.id}`, { method: "DELETE", headers: { Cookie: reloginCookie } });
    assert.equal(deleted.response.status, 200);
  }
  const emptyAfterDelete = await request("/api/memories", { headers: { Cookie: reloginCookie } });
  assert.equal(emptyAfterDelete.body.memories.length, 0);
});

test("private state endpoints reject requests without a session cookie", async () => {
  const { response, body } = await request("/api/state");
  assert.equal(response.status, 401);
  assert.equal(body.error, "Authentication required.");
});

test("state validation rejects invalid nested expense amounts", () => {
  const result = stateSchema.safeParse({
    trips: [{
      id: "trip-1",
      expenses: [{ id: "expense-1", amount: -1 }],
    }],
    current: "trip-1",
  });
  assert.equal(result.success, false);
});

test("session cookies use opaque tokens and only token hashes are persisted", () => {
  const token = createSessionToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(hashSessionToken(token), token);
  assert.equal(hashSessionToken(token), hashSessionToken(token));
});

test("password hashing stores a bcrypt hash and verifies only the correct password", async () => {
  const password = "TripsycTestPassword123";
  const hash = await hashPassword(password);
  assert.match(hash, /^\$2[ab]\$12\$/);
  assert.notEqual(hash, password);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword("incorrect-password", hash), false);
});
