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
}).safeParse(process.env);

if (!parsed.success) {
  throw new Error("Invalid backend configuration: " + parsed.error.issues.map((issue) => issue.message).join(" "));
}

module.exports = {
  ...parsed.data,
  CORS_ORIGINS: parsed.data.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
};
