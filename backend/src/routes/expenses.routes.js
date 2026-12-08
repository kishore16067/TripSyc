const express = require("express");
const requireAuth = require("../middleware/auth");
const requireTripAccess = require("../middleware/trip-access");
const validateBody = require("../middleware/validate");
const { expenseSchema } = require("../schemas/expense.schema");
const controller = require("../controllers/expenses.controller");

const router = express.Router({ mergeParams: true });
router.use(requireAuth, requireTripAccess);
router.get("/", controller.listExpenses);
router.post("/", validateBody(expenseSchema), controller.createExpense);
router.patch("/:expenseId", validateBody(expenseSchema), controller.updateExpense);
router.delete("/:expenseId", controller.deleteExpense);

module.exports = router;
