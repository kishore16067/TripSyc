const express = require("express");
const requireAuth = require("../middleware/auth");
const { listHiddenGems, getHiddenGemById, createHiddenGem } = require("../controllers/hidden-gems.controller");

const router = express.Router();

router.get("/", listHiddenGems);
router.get("/:id", getHiddenGemById);
router.post("/", requireAuth, createHiddenGem);

module.exports = router;
