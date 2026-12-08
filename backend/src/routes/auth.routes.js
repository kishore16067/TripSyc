const express = require("express");
const authRateLimit = require("../middleware/auth-rate-limit");
const requireAuth = require("../middleware/auth");
const validateBody = require("../middleware/validate");
const { loginSchema, registerSchema } = require("../schemas/auth.schema");
const controller = require("../controllers/auth.controller");

const router = express.Router();

router.post("/register", authRateLimit, validateBody(registerSchema), controller.register);
router.post("/login", authRateLimit, validateBody(loginSchema), controller.login);
router.get("/me", requireAuth, controller.me);
router.post("/logout", requireAuth, controller.logout);

module.exports = router;
