const express = require("express");
const requireAuth = require("../middleware/auth");
const validateBody = require("../middleware/validate");
const { profileSchema } = require("../schemas/profile.schema");
const controller = require("../controllers/profile.controller");

const router = express.Router();
router.use(requireAuth);
router.get("/", controller.getProfile);
router.patch("/", validateBody(profileSchema), controller.updateProfile);

module.exports = router;
