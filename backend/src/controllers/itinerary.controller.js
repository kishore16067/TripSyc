const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");

async function listStops(req, res) {
  const stops = await prisma.itineraryStop.findMany({
    where: { tripId: req.trip.id },
    orderBy: [{ day: "asc" }, { time: "asc" }],
  });
  res.json({ stops: stops.map((stop) => ({
    id: stop.id, day: stop.day, time: stop.time, what: stop.activity, notes: stop.notes,
  })) });
}

async function createStop(req, res) {
  const data = req.validatedBody;
  const stop = await prisma.itineraryStop.create({
    data: {
      id: data.id || crypto.randomUUID(),
      tripId: req.trip.id,
      day: data.day,
      time: data.time,
      activity: data.what,
      notes: data.notes,
    },
  });
  res.status(201).json({ stop: { id: stop.id, day: stop.day, time: stop.time, what: stop.activity, notes: stop.notes } });
}

async function updateStop(req, res) {
  const result = await prisma.itineraryStop.updateMany({
    where: { id: req.params.stopId, tripId: req.trip.id },
    data: {
      day: req.validatedBody.day,
      time: req.validatedBody.time,
      activity: req.validatedBody.what,
      notes: req.validatedBody.notes,
    },
  });
  if (!result.count) throw new HttpError(404, "Itinerary stop not found.");
  const stop = await prisma.itineraryStop.findUnique({ where: { id: req.params.stopId } });
  res.json({ stop: { id: stop.id, day: stop.day, time: stop.time, what: stop.activity, notes: stop.notes } });
}

async function deleteStop(req, res) {
  const result = await prisma.itineraryStop.deleteMany({
    where: { id: req.params.stopId, tripId: req.trip.id },
  });
  if (!result.count) throw new HttpError(404, "Itinerary stop not found.");
  res.json({ success: true });
}

module.exports = { listStops, createStop, updateStop, deleteStop };
