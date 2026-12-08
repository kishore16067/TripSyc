const { z } = require("zod");
const { plannerRequestSchema, planOptionSchema } = require("./planner.schema");

const shortText = z.string().max(500);
const dateOnly = z.string().refine((value) => {
  if (value === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const entry = z.object({ id: z.string().min(1).max(128) }).passthrough();
const trip = entry.extend({
  name: shortText.optional(),
  from: shortText.optional(),
  to: shortText.optional(),
  start: dateOnly.optional(),
  end: dateOnly.optional(),
  size: z.number().int().min(1).max(100).optional(),
  budget: z.number().finite().min(0).max(1_000_000_000).optional(),
  tier: z.enum(["backpacker", "comfort", "luxe", "mid-range"]).optional(),
  perm: z.enum(["everyone", "admins"]).optional(),
  moods: z.array(shortText).max(30).optional(),
  crew: z.array(z.object({
    name: shortText.optional(),
    email: z.string().email().max(254),
    role: z.enum(["member", "organiser", "organizer"]).optional(),
  }).passthrough()).max(100).optional(),
  stops: z.array(entry.extend({
    day: z.number().int().min(1).max(500).optional(),
    what: shortText.optional(),
    time: z.string().max(30).optional(),
    notes: shortText.optional(),
  })).max(500).optional(),
  ideas: z.array(entry.extend({
    title: shortText.optional(),
    type: shortText.optional(),
    by: shortText.optional(),
    voters: z.array(shortText).max(500).optional(),
  })).max(500).optional(),
  polls: z.array(entry.extend({
    question: shortText.optional(),
    category: shortText.optional(),
    options: z.array(z.object({
      id: z.string().max(128).optional(),
      text: shortText,
      voters: z.array(shortText).max(500).optional(),
    }).passthrough()).max(50).optional(),
  })).max(200).optional(),
  expenses: z.array(entry.extend({
    what: shortText.optional(),
    amount: z.number().finite().min(0).max(1_000_000_000).optional(),
    paidBy: shortText.optional(),
    category: shortText.optional(),
    at: z.number().finite().optional(),
    shares: z.record(z.string(), z.number().finite().min(0)).optional(),
  })).max(1000).optional(),
  packing: z.array(entry.extend({
    item: shortText.optional(),
    category: shortText.optional(),
    assignee: shortText.optional(),
    done: z.boolean().optional(),
  })).max(1000).optional(),
  tasks: z.array(entry.extend({
    title: shortText.optional(),
    assignee: shortText.optional(),
    done: z.boolean().optional(),
    at: z.number().finite().optional(),
  })).max(1000).optional(),
  announcements: z.array(entry.extend({
    text: shortText.optional(),
    by: shortText.optional(),
    at: z.number().finite().optional(),
  })).max(1000).optional(),
  travelDetails: z.array(entry.extend({
    type: z.enum(["transport", "accommodation"]),
    title: shortText,
    provider: shortText.optional(),
    from: shortText.optional(),
    to: shortText.optional(),
    reference: shortText.optional(),
    startAt: z.string().max(40).optional(),
    endAt: z.string().max(40).optional(),
    amount: z.number().finite().min(0).nullable().optional(),
    currency: z.string().length(3).optional(),
    notes: z.string().max(2000).optional(),
  })).max(500).optional(),
  plannerPlan: z.object({
    inputs: plannerRequestSchema,
    selectedOption: planOptionSchema,
    source: z.enum(["ai", "guided"]),
    notice: z.string().max(500).optional(),
  }).nullable().optional(),
  checks: z.record(z.string(), z.boolean()).optional(),
}).passthrough().superRefine((tripValue, context) => {
  if (tripValue.start && tripValue.end && tripValue.end < tripValue.start) {
    context.addIssue({ code: "custom", path: ["end"], message: "Trip end date cannot be before its start date." });
  }
});

const stateSchema = z.object({
  trips: z.array(trip).max(200),
  current: z.string().max(128).nullable().optional(),
}).passthrough();

module.exports = { stateSchema, tripSchema: trip };
