const path = require("node:path");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const express = require("express");
const prisma = require("./config/prisma");
const env = require("./config/env");
const errorHandler = require("./middleware/error-handler");

const app = express();
const webRoot = path.resolve(__dirname, "../..");
const allowedOrigins = new Set(env.CORS_ORIGINS);

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cache-Control", req.path.startsWith("/api") ? "no-store" : "no-cache");
  next();
});
app.use(cors({
  origin(origin, callback) {
    const isLocalDevOrigin = env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "");
    callback(null, !origin || allowedOrigins.has(origin) || isLocalDevOrigin);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/api/health", (req, res) => {
  res.json({ success: true, service: "Tripsyc API" });
});
app.get("/api/test", (req, res) => {
  res.json({ success: true, message: "Tripsyc API is working." });
});
app.use("/api/health", require("./routes/health.routes"));

app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/planner", require("./routes/planner.routes"));
app.use("/api/eco", require("./routes/eco.routes"));
app.use("/api/state", require("./routes/state.routes"));
app.use("/api/profile", require("./routes/profile.routes"));
app.use("/api/chat", require("./routes/chat.routes"));
app.use("/api/destinations", require("./routes/destinations.routes"));
app.use("/api/hidden-gems", require("./routes/hidden-gems.routes"));
app.use("/api/stays", require("./routes/stays.routes"));
app.use("/api/memories", require("./routes/memories.routes"));
app.use("/api/translate", require("./routes/translate.routes"));
app.use("/api/command-centre", require("./routes/command-centre.routes"));
app.use("/api/trips/:tripId/itinerary", require("./routes/itinerary.routes"));
app.use("/api/trips/:tripId/expenses", require("./routes/expenses.routes"));
app.use("/api/trips/:tripId/travel-details", require("./routes/travel-details.routes"));
app.use("/api/trips", require("./routes/trips.routes"));
app.use("/api", (req, res) => res.status(404).json({ error: "API endpoint not found." }));
const PUBLIC_HTML_OR_CSS = /^\/[a-z0-9_-]+\.(html|css)$/i;
const PUBLIC_ROOT_JS = new Set([
  "/api-config.js",
  "/app.js",
  "/chatbot.js",
  "/command-centre.js",
  "/dashboard-overview.js",
  "/eco.js",
  "/explore.js",
  "/hidden-gems.js",
  "/memories.js",
  "/planner.js",
  "/stays.js",
  "/theme.js",
  "/translator.js",
  "/translator-speech.js",
]);
const PUBLIC_DATA_FILES = new Set(["/data/india.js", "/data/world.js", "/data/hidden-gems.js"]);
const PUBLIC_ASSET_FILE = /^\/assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(svg|png|jpg|jpeg|webp|gif|ico)$/i;

app.use((req, res, next) => {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    return res.status(404).json({ error: "Not found." });
  }
  if (decodedPath.includes("..") || decodedPath.includes("\\") || decodedPath.includes("\0")) {
    return res.status(404).json({ error: "Not found." });
  }
  if (
    decodedPath === "/" ||
    PUBLIC_HTML_OR_CSS.test(decodedPath) ||
    PUBLIC_ROOT_JS.has(decodedPath) ||
    PUBLIC_DATA_FILES.has(decodedPath) ||
    PUBLIC_ASSET_FILE.test(decodedPath)
  ) {
    return next();
  }
  return res.status(404).json({ error: "Not found." });
});
app.use(express.static(webRoot, { dotfiles: "ignore", index: "index.html" }));
app.use((req, res) => res.status(404).json({ error: "Not found." }));
app.use(errorHandler);

module.exports = app;
