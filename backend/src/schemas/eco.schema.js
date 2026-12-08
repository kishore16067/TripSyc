const { z } = require("zod");

const TRANSPORT_MODES = ["flight", "car", "bus", "train", "bicycle", "walking"];

const ecoCalculateSchema = z.object({
  origin: z.string().trim().max(120).optional().default(""),
  destination: z.string().trim().max(120).optional().default(""),
  distanceKm: z.coerce.number().finite().min(0).max(50000).optional(),
  transportMode: z.enum(TRANSPORT_MODES),
  travellers: z.coerce.number().int().min(1).max(100).default(1),
  roundTrip: z.boolean().default(true),
}).superRefine((value, ctx) => {
  const hasDistance = typeof value.distanceKm === "number" && value.distanceKm > 0;
  const hasRoute = Boolean(value.origin && value.destination);
  if (!hasDistance && !hasRoute) {
    ctx.addIssue({
      code: "custom",
      path: ["distanceKm"],
      message: "Enter a distance in km or provide both origin and destination.",
    });
  }
});

const ecoActivitySchema = z.object({
  tripId: z.string().trim().max(128).nullable().optional(),
  title: z.string().trim().min(1).max(160),
  origin: z.string().trim().max(120).optional().default(""),
  destination: z.string().trim().max(120).optional().default(""),
  distanceKm: z.coerce.number().finite().gt(0).max(50000),
  transportMode: z.enum(TRANSPORT_MODES),
  travellers: z.coerce.number().int().min(1).max(100).default(1),
  roundTrip: z.boolean().default(true),
  travelDate: z.string().trim().max(40).optional().default(""),
});

module.exports = {
  TRANSPORT_MODES,
  ecoCalculateSchema,
  ecoActivitySchema,
};
