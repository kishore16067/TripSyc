const path = require("node:path");
const { z } = require("zod");

require("dotenv").config({ path: path.join(__dirname, "../../.env") });

const parsed = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65535).default(5000),
  SESSION_COOKIE_NAME: z.string().min(1).default("tripsyc_session"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  CORS_ORIGINS: z.string().default("http://localhost:5000"),
  AI_PROVIDER_API_KEY: z.string().optional().default(""),
  AI_PROVIDER_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  AI_PROVIDER_MODEL: z.string().min(1).default("gpt-4o-mini"),
  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().optional().default(""),
  APP_BASE_URL: z.string().url().default("http://localhost:5000"),
  MYMEMORY_EMAIL: z.string().optional().default(""),
  LIBRETRANSLATE_URL: z.string().optional().default(""),
  LIBRETRANSLATE_API_KEY: z.string().optional().default(""),
  MAP_TILE_URL: z.string().optional().default("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"),
  MAP_TILE_ATTRIBUTION: z.string().optional().default("Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, USGS, OpenStreetMap contributors"),
  MAP_FALLBACK_TILE_URL: z.string().optional().default("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}"),
  MAP_FALLBACK_TILE_ATTRIBUTION: z.string().optional().default("Tiles &copy; Esri"),
  MAP_NOMINATIM_URL: z.string().optional().default("https://nominatim.openstreetmap.org"),
  MAP_OSRM_URL: z.string().optional().default("https://router.project-osrm.org"),
  MAP_OVERPASS_URL: z.string().optional().default("https://overpass-api.de/api/interpreter"),
}).safeParse(process.env);

if (!parsed.success) {
  throw new Error("Invalid backend configuration: " + parsed.error.issues.map((issue) => issue.message).join(" "));
}

module.exports = {
  ...parsed.data,
  CORS_ORIGINS: parsed.data.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
};
