const { z } = require("zod");

const travelDetailSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  type: z.enum(["transport", "accommodation"]),
  title: z.string().trim().min(1).max(200),
  provider: z.string().max(200).default(""),
  from: z.string().max(200).default(""),
  to: z.string().max(200).default(""),
  reference: z.string().max(200).default(""),
  startAt: z.string().datetime().optional().or(z.literal("")),
  endAt: z.string().datetime().optional().or(z.literal("")),
  amount: z.number().finite().min(0).max(1_000_000_000).nullable().optional(),
  currency: z.string().trim().length(3).default("INR"),
  notes: z.string().max(2000).default(""),
});

module.exports = { travelDetailSchema };
