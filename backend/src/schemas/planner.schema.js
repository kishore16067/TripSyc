const { z } = require("zod");

const travelDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid travel date.");

const plannerRequestSchema = z.object({
  scope: z.enum(["India", "International"]),
  country: z.string().trim().min(2).max(80),
  state: z.string().trim().max(80).default(""),
  startLocation: z.string().trim().min(2).max(100),
  destination: z.string().trim().min(2).max(100),
  travelDate: travelDateSchema,
  days: z.coerce.number().int().min(1).max(30),
  travellers: z.coerce.number().int().min(1).max(100),
  budget: z.coerce.number().finite().min(0).max(100000000),
  transport: z.enum(["flight", "train", "bus", "car", "bicycle", "walking", "mixed", "other"]),
  preferences: z.string().trim().max(800).default(""),
});

const planOptionSchema = z.object({
  id: z.enum(["budget", "luxury", "eco"]),
  title: z.string().min(1).max(100),
  summary: z.string().min(1).max(500),
  itinerary: z.array(z.object({
    day: z.number().int().min(1).max(30),
    theme: z.string().max(180),
    morning: z.string().max(500),
    afternoon: z.string().max(500),
    evening: z.string().max(500),
    places: z.array(z.string().max(140)).max(8),
    restaurants: z.array(z.string().max(180)).max(4),
    bestTime: z.string().max(180),
  })).min(1).max(30),
  recommendedHotels: z.array(z.object({
    name: z.string().max(140),
    type: z.string().max(100),
    area: z.string().max(160),
    estimatedNightlyCost: z.number().finite().min(0),
  })).max(5),
  estimatedExpenses: z.object({
    transport: z.number().finite().min(0),
    accommodation: z.number().finite().min(0),
    food: z.number().finite().min(0),
    activities: z.number().finite().min(0),
    localTravel: z.number().finite().min(0),
  }),
  estimatedTotal: z.number().finite().min(0),
  estimatedCo2KgPerTraveller: z.number().finite().min(0),
  transportSuggestions: z.array(z.string().max(260)).max(6),
  bestTimesToVisit: z.string().max(300),
  notes: z.array(z.string().max(260)).max(8),
});

const planResponseSchema = z.object({ options: z.array(planOptionSchema).length(3) });

module.exports = { plannerRequestSchema, planOptionSchema, planResponseSchema };
