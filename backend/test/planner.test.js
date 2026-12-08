const assert = require("node:assert/strict");
const { test } = require("node:test");
const { plannerRequestSchema, planResponseSchema } = require("../src/schemas/planner.schema");
const { buildGuidedOptions } = require("../src/services/planner.service");
const { tripSchema } = require("../src/schemas/state.schema");

const request = {
  scope: "India",
  country: "India",
  state: "Tamil Nadu",
  startLocation: "Chennai",
  destination: "Madurai",
  travelDate: "2027-01-15",
  days: 2,
  travellers: 3,
  budget: 12000,
  transport: "train",
  preferences: "heritage, vegetarian food",
};

test("planner request validates the required route, date, duration, group, and budget", () => {
  assert.equal(plannerRequestSchema.safeParse(request).success, true);
  assert.equal(plannerRequestSchema.safeParse({ ...request, days: 31 }).success, false);
  assert.equal(plannerRequestSchema.safeParse({ ...request, travelDate: "2027-02-30" }).success, false);
});

test("guided plan returns budget, luxury, and eco options with one item per day", () => {
  const parsedInput = plannerRequestSchema.parse(request);
  const options = buildGuidedOptions(parsedInput);
  assert.deepEqual(options.map((option) => option.id), ["budget", "luxury", "eco"]);
  for (const option of options) {
    assert.equal(option.itinerary.length, request.days);
    assert.ok(option.estimatedTotal > 0);
    assert.ok(option.recommendedHotels.length > 0);
    assert.ok(option.estimatedCo2KgPerTraveller > 0);
    assert.equal(planResponseSchema.safeParse({ options }).success, true);
  }
  assert.ok(options[2].estimatedCo2KgPerTraveller < options[0].estimatedCo2KgPerTraveller);
});

test("smart plan data can be saved on a trip without losing the existing trip shape", () => {
  const option = buildGuidedOptions(plannerRequestSchema.parse(request))[0];
  const trip = {
    id: "phase-one-test-trip",
    name: "Madurai",
    from: "Chennai",
    to: "Madurai",
    start: request.travelDate,
    end: "2027-01-16",
    size: 3,
    budget: option.estimatedTotal,
    tier: "backpacker",
    moods: [],
    plannerPlan: { inputs: request, selectedOption: option, source: "guided", notice: "Guided estimates." },
  };
  const result = tripSchema.safeParse(trip);
  assert.equal(result.success, true, result.success ? "" : result.error.message);
  assert.equal(result.data.plannerPlan.selectedOption.id, "budget");
});
