const express = require("express");
const requireAuth = require("../middleware/auth");
const validateBody = require("../middleware/validate");
const { saveStaySchema, reviewSchema } = require("../schemas/stay.schema");
const controller = require("../controllers/stays.controller");

const router = express.Router();

router.use(requireAuth);
router.get("/search", controller.search);
router.get("/saved", controller.listSaved);
router.post("/saved", validateBody(saveStaySchema), controller.saveStay);
router.delete("/saved/:savedStayId", controller.removeSaved);
router.get("/:stayId/reviews", controller.listReviews);
router.post("/:stayId/reviews", validateBody(reviewSchema), controller.createReview);

module.exports = router;
