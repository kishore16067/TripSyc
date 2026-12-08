const express = require("express");
const requireAuth = require("../middleware/auth");
const chatRateLimit = require("../middleware/chat-rate-limit");
const validateBody = require("../middleware/validate");
const { plannerRequestSchema } = require("../schemas/planner.schema");
const controller = require("../controllers/planner.controller");

const router = express.Router();
router.use(requireAuth);
router.post("/generate", chatRateLimit, validateBody(plannerRequestSchema), controller.generate);

module.exports = router;
