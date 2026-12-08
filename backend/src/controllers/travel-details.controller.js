const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");

function serialize(detail) {
  return {
    id: detail.id,
    type: detail.type,
    title: detail.title,
    provider: detail.provider,
    from: detail.from,
    to: detail.to,
    reference: detail.reference,
    startAt: detail.startAt ? detail.startAt.toISOString() : "",
    endAt: detail.endAt ? detail.endAt.toISOString() : "",
    amount: detail.amount === null ? null : Number(detail.amount),
    currency: detail.currency,
    notes: detail.notes,
  };
}

async function listDetails(req, res) {
  const details = await prisma.tripTravelDetail.findMany({
    where: { tripId: req.trip.id },
    orderBy: { startAt: "asc" },
  });
  res.json({ details: details.map(serialize) });
}

async function createDetail(req, res) {
  const data = req.validatedBody;
  const detail = await prisma.tripTravelDetail.create({
    data: {
      ...data,
      id: data.id || crypto.randomUUID(),
      tripId: req.trip.id,
      startAt: data.startAt ? new Date(data.startAt) : null,
      endAt: data.endAt ? new Date(data.endAt) : null,
    },
  });
  res.status(201).json({ detail: serialize(detail) });
}

async function updateDetail(req, res) {
  const data = req.validatedBody;
  const existing = await prisma.tripTravelDetail.findFirst({
    where: { id: req.params.detailId, tripId: req.trip.id },
    select: { id: true },
  });
  if (!existing) throw new HttpError(404, "Travel detail not found.");
  const detail = await prisma.tripTravelDetail.update({
    where: { id: existing.id },
    data: {
      ...data,
      startAt: data.startAt ? new Date(data.startAt) : null,
      endAt: data.endAt ? new Date(data.endAt) : null,
    },
  });
  res.json({ detail: serialize(detail) });
}

async function deleteDetail(req, res) {
  const result = await prisma.tripTravelDetail.deleteMany({
    where: { id: req.params.detailId, tripId: req.trip.id },
  });
  if (!result.count) throw new HttpError(404, "Travel detail not found.");
  res.json({ success: true });
}

module.exports = { listDetails, createDetail, updateDetail, deleteDetail };
