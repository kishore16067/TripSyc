const express = require("express");
const rateLimit = require("express-rate-limit");
const validateBody = require("../middleware/validate");
const { translateRequestSchema } = require("../schemas/translate.schema");
const controller = require("../controllers/translate.controller");

const router = express.Router();

const translateRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many translation requests. Please wait a minute and try again." },
});

router.get("/languages", controller.listLanguages);
router.get("/tts", translateRateLimit, controller.tts);
router.post("/", translateRateLimit, validateBody(translateRequestSchema), controller.translate);

module.exports = router;
