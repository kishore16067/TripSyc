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
app.use("/api/stays", require("./routes/stays.routes"));
app.use("/api/memories", require("./routes/memories.routes"));
app.use("/api/trips/:tripId/itinerary", require("./routes/itinerary.routes"));
app.use("/api/trips/:tripId/expenses", require("./routes/expenses.routes"));
app.use("/api/trips/:tripId/travel-details", require("./routes/travel-details.routes"));
app.use("/api/trips", require("./routes/trips.routes"));
app.use("/api", (req, res) => res.status(404).json({ error: "API endpoint not found." }));
const ALLOWED_STATIC_EXT = /\.(html|css|js|svg|png|jpg|jpeg|webp|gif|ico)$/i;
const BLOCKED_STATIC_PREFIX = /^\/(backend|node_modules|\.git|\.vscode|\.neuron)(\/|$)/i;
const BLOCKED_ROOT_BACKEND_JS = /^\/(env|email\.service(\.test)?|trip\.schema|trips\.(controller|routes))\.js$/i;

app.use((req, res, next) => {
  const reqPath = req.path;
  if (reqPath === "/") return next();
  if (BLOCKED_STATIC_PREFIX.test(reqPath) || BLOCKED_ROOT_BACKEND_JS.test(reqPath)) {
    return res.status(404).json({ error: "Not found." });
  }
  const isAllowedDir = reqPath.startsWith("/assets/") || reqPath.startsWith("/data/") || !reqPath.slice(1).includes("/");
  if (isAllowedDir && ALLOWED_STATIC_EXT.test(reqPath)) {
    return next();
  }
  return res.status(404).json({ error: "Not found." });
});
app.use(express.static(webRoot, { dotfiles: "ignore", index: "index.html" }));
app.use((req, res) => res.status(404).json({ error: "Not found." }));
app.use(errorHandler);

module.exports = app;
