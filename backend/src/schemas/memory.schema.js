const { z } = require("zod");

const optionalDate = z
  .string()
  .max(40)
  .optional()
  .default("")
  .refine((val) => {
    if (!val) return true;
    const d = new Date(val.length === 10 ? val + "T00:00:00.000Z" : val);
    return !Number.isNaN(d.getTime());
  }, "Enter a valid travel date.");

const albumCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  destination: z.string().trim().max(160).optional().default(""),
  description: z.string().trim().max(2000).optional().default(""),
  travelDate: optionalDate,
  tripId: z.string().trim().max(128).nullable().optional(),
});

const albumUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  destination: z.string().trim().max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  travelDate: optionalDate.optional(),
  tripId: z.string().trim().max(128).nullable().optional(),
});

const memoryUpdateSchema = z.object({
  albumId: z.string().trim().min(1).max(128).optional(),
  caption: z.string().trim().max(240).optional(),
  description: z.string().trim().max(2000).optional(),
  destination: z.string().trim().max(160).optional(),
  travelDate: optionalDate.optional(),
});

module.exports = {
  albumCreateSchema,
  albumUpdateSchema,
  memoryUpdateSchema,
};
