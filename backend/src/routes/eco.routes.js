const express = require("express");
const requireAuth = require("../middleware/auth");
const validateBody = require("../middleware/validate");
const { ecoCalculateSchema, ecoActivitySchema } = require("../schemas/eco.schema");
const controller = require("../controllers/eco.controller");

const router = express.Router();
router.use(requireAuth);
router.get("/analytics", controller.analytics);
router.post("/calculate", validateBody(ecoCalculateSchema), controller.calculate);
router.post("/activities", validateBody(ecoActivitySchema), controller.createActivity);
router.delete("/activities/:activityId", controller.deleteActivity);

module.exports = router;
