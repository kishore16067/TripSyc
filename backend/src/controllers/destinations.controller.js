const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");

async function listSaved(req, res) {
  const saved = await prisma.savedDestination.findMany({
    where: { userId: req.user.id },
    include: { destination: true },
    orderBy: { savedAt: "desc" },
  });
  res.json({ destinations: saved.map((item) => ({ ...item.destination, savedAt: item.savedAt })) });
}

async function saveDestination(req, res) {
  const destination = req.validatedBody;
  if (destination.id !== req.params.destinationId) {
    throw new HttpError(400, "The destination id does not match the request URL.");
  }
  const destinationData = {
    ...destination,
    latitude: destination.latitude ?? null,
    longitude: destination.longitude ?? null,
  };
  await prisma.destination.upsert({
    where: { id: destination.id },
    create: destinationData,
    update: {},
  });
  const saved = await prisma.savedDestination.upsert({
    where: {
      userId_destinationId: { userId: req.user.id, destinationId: destination.id },
    },
    create: { userId: req.user.id, destinationId: destination.id },
    update: {},
    include: { destination: true },
  });
  res.status(201).json({ destination: saved.destination, savedAt: saved.savedAt });
}

async function removeSaved(req, res) {
  const result = await prisma.savedDestination.deleteMany({
    where: { userId: req.user.id, destinationId: req.params.destinationId },
  });
  if (!result.count) throw new HttpError(404, "Saved destination not found.");
  res.json({ success: true });
}

module.exports = { listSaved, saveDestination, removeSaved };
