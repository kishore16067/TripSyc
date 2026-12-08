const express = require("express");
const requireAuth = require("../middleware/auth");
const requireTripAccess = require("../middleware/trip-access");
const tripJoinRateLimit = require("../middleware/trip-join-rate-limit");
const validateBody = require("../middleware/validate");
const { tripSchema, joinSchema, invitationSchema } = require("../schemas/trip.schema");
const controller = require("../controllers/trips.controller");

const router = express.Router();
router.use(requireAuth);
router.get("/", controller.listTrips);
router.post("/", validateBody(tripSchema), controller.createTrip);
router.post("/join", tripJoinRateLimit, validateBody(joinSchema), controller.joinTrip);
router.post("/:tripId/invitations", requireTripAccess, validateBody(invitationSchema), controller.inviteMember);
router.get("/:tripId", requireTripAccess, controller.getTrip);
router.patch("/:tripId", requireTripAccess, validateBody(tripSchema), controller.updateTrip);
router.delete("/:tripId", requireTripAccess, controller.deleteTrip);

module.exports = router;
