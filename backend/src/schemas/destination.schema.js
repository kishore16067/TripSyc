const { z } = require("zod");

const destinationSchema = z.object({
  id: z.string().trim().min(1).max(300),
  name: z.string().trim().min(1).max(200),
  country: z.string().max(120).default(""),
  region: z.string().max(120).default(""),
  kind: z.string().max(80).default(""),
  description: z.string().max(2000).default(""),
  bestSeason: z.string().max(120).default(""),
  costTier: z.string().max(80).default(""),
  tags: z.array(z.string().max(40)).max(30).default([]),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  imageUrl: z.string().url().max(2000).or(z.literal("")).default(""),
  sourceUrl: z.string().url().max(2000).or(z.literal("")).default(""),
});

module.exports = { destinationSchema };
