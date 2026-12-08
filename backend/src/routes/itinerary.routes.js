const express = require("express");
const requireAuth = require("../middleware/auth");
const requireTripAccess = require("../middleware/trip-access");
const validateBody = require("../middleware/validate");
const { stopSchema } = require("../schemas/itinerary.schema");
const controller = require("../controllers/itinerary.controller");

const router = express.Router({ mergeParams: true });
router.use(requireAuth, requireTripAccess);
router.get("/", controller.listStops);
router.post("/", validateBody(stopSchema), controller.createStop);
router.patch("/:stopId", validateBody(stopSchema), controller.updateStop);
router.delete("/:stopId", controller.deleteStop);

module.exports = router;
