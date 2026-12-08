const { z } = require("zod");

const stopSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  day: z.number().int().min(1).max(500),
  time: z.string().max(30).default(""),
  what: z.string().trim().min(1).max(500),
  notes: z.string().max(2000).default(""),
});

module.exports = { stopSchema };
