const express = require("express");
const requireAuth = require("../middleware/auth");
const requireTripAccess = require("../middleware/trip-access");
const validateBody = require("../middleware/validate");
const { travelDetailSchema } = require("../schemas/travel-detail.schema");
const controller = require("../controllers/travel-details.controller");

const router = express.Router({ mergeParams: true });
router.use(requireAuth, requireTripAccess);
router.get("/", controller.listDetails);
router.post("/", validateBody(travelDetailSchema), controller.createDetail);
router.patch("/:detailId", validateBody(travelDetailSchema), controller.updateDetail);
router.delete("/:detailId", controller.deleteDetail);

module.exports = router;
