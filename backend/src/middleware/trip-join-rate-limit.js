const { rateLimit } = require("express-rate-limit");

const tripJoinRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many invite-code attempts. Please try again later." },
});

module.exports = tripJoinRateLimit;
