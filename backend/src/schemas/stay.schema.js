const { z } = require("zod");

const STAY_CATEGORIES = [
  "Budget Hotels",
  "3-Star Hotels",
  "Luxury Hotels",
  "Homestays",
  "Resorts",
  "Guest Houses",
];

const searchStaysQuerySchema = z.object({
  destination: z.string().trim().min(1).max(200),
  checkIn: z.string().max(40).optional().default(""),
  checkOut: z.string().max(40).optional().default(""),
  adults: z.coerce.number().int().min(1).max(30).default(2),
  rooms: z.coerce.number().int().min(1).max(20).default(1),
  budget: z.coerce.number().finite().min(0).max(10_000_000).optional(),
});

const saveStaySchema = z.object({
  tripId: z.string().trim().min(1).max(128),
  externalId: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(200),
  category: z.enum(STAY_CATEGORIES).default("3-Star Hotels"),
  destination: z.string().trim().max(200).default(""),
  address: z.string().trim().max(400).default(""),
  imageUrl: z.string().max(2000).default(""),
  pricePerNight: z.number().finite().min(0).max(10_000_000),
  nights: z.number().int().min(1).max(365).default(1),
  adults: z.number().int().min(1).max(30).default(2),
  rooms: z.number().int().min(1).max(20).default(1),
  totalPrice: z.number().finite().min(0).max(100_000_000).optional(),
  currency: z.string().trim().length(3).default("INR"),
  rating: z.number().finite().min(0).max(5).nullable().optional(),
  reviewCount: z.number().int().min(0).max(100000).default(0),
  facilities: z.array(z.string().trim().max(80)).max(30).default([]),
  nearbyAttraction: z.string().trim().max(250).default(""),
  distanceKm: z.number().finite().min(0).max(1000).nullable().optional(),
  phone: z.string().trim().max(80).default(""),
  website: z.string().trim().max(2000).default(""),
  bookingUrl: z.string().trim().max(2000).default(""),
  checkIn: z.string().max(40).optional().default(""),
  checkOut: z.string().max(40).optional().default(""),
  sourceType: z.enum(["openstreetmap", "estimated"]).default("estimated"),
  notes: z.string().trim().max(2000).default(""),
});

const reviewSchema = z.object({
  stayName: z.string().trim().min(1).max(200).optional().default(""),
  destination: z.string().trim().max(200).optional().default(""),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).default(""),
});

module.exports = {
  STAY_CATEGORIES,
  searchStaysQuerySchema,
  saveStaySchema,
  reviewSchema,
};
