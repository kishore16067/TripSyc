const express = require("express");
const requireAuth = require("../middleware/auth");
const validateBody = require("../middleware/validate");
const { stateSchema } = require("../schemas/state.schema");
const controller = require("../controllers/state.controller");

const router = express.Router();
router.use(requireAuth);
router.get("/", controller.readState);
router.put("/", validateBody(stateSchema), controller.writeState);

module.exports = router;
