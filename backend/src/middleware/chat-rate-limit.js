const { rateLimit } = require("express-rate-limit");

const chatRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many assistant requests. Please wait a minute and try again." },
});

module.exports = chatRateLimit;
