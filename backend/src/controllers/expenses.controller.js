const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");

function serialize(expense) {
  return {
    id: expense.id,
    what: expense.title,
    amount: Number(expense.amount),
    paidBy: expense.paidBy,
    category: expense.category,
    currency: expense.currency,
    at: (expense.date || expense.createdAt).getTime(),
    shares: Object.fromEntries(expense.shares.map((share) => [share.member, Number(share.amount)])),
  };
}

async function listExpenses(req, res) {
  const expenses = await prisma.expense.findMany({
    where: { tripId: req.trip.id },
    include: { shares: true },
    orderBy: { date: "asc" },
  });
  res.json({ expenses: expenses.map(serialize) });
}

async function createExpense(req, res) {
  const data = req.validatedBody;
  const expense = await prisma.expense.create({
    data: {
      id: data.id || crypto.randomUUID(),
      tripId: req.trip.id,
      title: data.what,
      amount: data.amount,
      paidBy: data.paidBy,
      category: data.category,
      currency: data.currency,
      date: data.at ? new Date(data.at) : new Date(),
      shares: { create: Object.entries(data.shares).map(([member, amount]) => ({ member, amount })) },
    },
    include: { shares: true },
  });
  res.status(201).json({ expense: serialize(expense) });
}

async function updateExpense(req, res) {
  const data = req.validatedBody;
  const existing = await prisma.expense.findFirst({
    where: { id: req.params.expenseId, tripId: req.trip.id },
    select: { id: true },
  });
  if (!existing) throw new HttpError(404, "Expense not found.");
  const expense = await prisma.$transaction(async (tx) => {
    await tx.expenseShare.deleteMany({ where: { expenseId: existing.id } });
    return tx.expense.update({
      where: { id: existing.id },
      data: {
        title: data.what,
        amount: data.amount,
        paidBy: data.paidBy,
        category: data.category,
        currency: data.currency,
        date: data.at ? new Date(data.at) : new Date(),
        shares: { create: Object.entries(data.shares).map(([member, amount]) => ({ member, amount })) },
      },
      include: { shares: true },
    });
  });
  res.json({ expense: serialize(expense) });
}

async function deleteExpense(req, res) {
  const result = await prisma.expense.deleteMany({
    where: { id: req.params.expenseId, tripId: req.trip.id },
  });
  if (!result.count) throw new HttpError(404, "Expense not found.");
  res.json({ success: true });
}

module.exports = { listExpenses, createExpense, updateExpense, deleteExpense };
