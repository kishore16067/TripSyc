const { z } = require("zod");

const listHiddenGemsQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  state: z.string().trim().max(100).optional().default(""),
  category: z.string().trim().max(60).optional().default(""),
  budget: z.enum(["", "low", "mid", "high"]).optional().default(""),
});

const createHiddenGemSchema = z.object({
  name: z.string().trim().min(2).max(100),
  state: z.string().trim().max(100).optional().default(""),
  country: z.string().trim().min(2).max(100).default("India"),
  description: z.string().trim().min(20).max(1500),
  budgetPerDay: z.coerce.number().min(0).max(1000000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(6).optional().default([]),
  latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
  longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
});

module.exports = {
  listHiddenGemsQuerySchema,
  createHiddenGemSchema,
};
