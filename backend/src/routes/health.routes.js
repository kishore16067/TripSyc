const express = require("express");
const router = express.Router();

// Health check endpoints
router.get("/ready", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

router.get("/live", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

module.exports = router;