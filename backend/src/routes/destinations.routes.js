const express = require("express");
const requireAuth = require("../middleware/auth");
const validateBody = require("../middleware/validate");
const { destinationSchema } = require("../schemas/destination.schema");
const controller = require("../controllers/destinations.controller");

const router = express.Router();
router.use(requireAuth);
router.get("/saved", controller.listSaved);
router.post("/:destinationId/save", validateBody(destinationSchema), controller.saveDestination);
router.delete("/:destinationId/save", controller.removeSaved);

module.exports = router;
