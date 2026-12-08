const { z } = require("zod");

const expenseSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  what: z.string().trim().min(1).max(300),
  amount: z.number().finite().positive().max(1_000_000_000),
  paidBy: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(80).default("miscellaneous"),
  currency: z.string().trim().length(3).default("INR"),
  at: z.number().finite().optional(),
  shares: z.record(z.string().max(200), z.number().finite().min(0)).default({}),
}).superRefine((expense, context) => {
  const total = Object.values(expense.shares).reduce((sum, amount) => sum + amount, 0);
  if (total > expense.amount + 0.01) {
    context.addIssue({ code: "custom", path: ["shares"], message: "Expense shares cannot exceed the expense amount." });
  }
});

module.exports = { expenseSchema };
