const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");
const { getState, serializeTrip, tripIncludes, writeTrip } = require("../services/state.service");
const { sendTripInvitation } = require("../services/email.service");

async function listTrips(req, res) {
  const state = await getState(req.user);
  res.json({ trips: state.trips });
}

async function getTrip(req, res) {
  const trip = await prisma.trip.findUnique({
    where: { id: req.trip.id },
    include: tripIncludes,
  });
  res.json({ trip: serializeTrip(trip) });
}

async function createTrip(req, res) {
  const exists = await prisma.trip.findUnique({ where: { id: req.validatedBody.id }, select: { id: true } });
  if (exists) throw new HttpError(409, "A trip with that id already exists.");
  await prisma.$transaction((tx) => writeTrip(tx, req.user.id, req.validatedBody));
  const trip = await prisma.trip.findUnique({
    where: { id: req.validatedBody.id },
    include: tripIncludes,
  });
  res.status(201).json({ trip: serializeTrip(trip) });
}

async function updateTrip(req, res) {
  if (req.validatedBody.id !== req.trip.id) {
    throw new HttpError(400, "The trip id cannot be changed.");
  }
  await prisma.$transaction((tx) => writeTrip(tx, req.user.id, req.validatedBody));
  const trip = await prisma.trip.findUnique({ where: { id: req.trip.id }, include: tripIncludes });
  res.json({ trip: serializeTrip(trip) });
}

async function deleteTrip(req, res) {
  if (!req.tripIsOwner) throw new HttpError(403, "Only the trip owner can delete this trip.");
  await prisma.trip.delete({ where: { id: req.trip.id } });
  res.json({ success: true });
}

async function joinTrip(req, res) {
  const trip = await prisma.trip.findUnique({
    where: { inviteCode: req.validatedBody.code.toUpperCase() },
    select: { id: true, ownerId: true },
  });
  if (!trip) throw new HttpError(404, "That invite code was not found.");
  if (trip.ownerId === req.user.id) throw new HttpError(409, "You already own this trip.");
  await prisma.$transaction(async (tx) => {
    await tx.tripMember.upsert({
      where: { tripId_email: { tripId: trip.id, email: req.user.email } },
      create: {
        tripId: trip.id,
        userId: req.user.id,
        name: req.user.name,
        email: req.user.email,
        role: "member",
        status: "active",
        joinedAt: new Date(),
      },
      update: { userId: req.user.id, status: "active", joinedAt: new Date() },
    });
    await tx.user.update({
      where: { id: req.user.id },
      data: { currentTripId: trip.id },
    });
  });
  res.status(200).json({ success: true, tripId: trip.id });
}

async function inviteMember(req, res) {
  const { name, role } = req.validatedBody;
  const email = req.validatedBody.email.toLowerCase();
  const trip = await prisma.trip.findUnique({
    where: { id: req.trip.id },
    include: { owner: { select: { name: true } } },
  });
  if (!trip) throw new HttpError(404, "Trip not found.");

  const accepted = await sendTripInvitation({
    to: email,
    recipientName: name,
    inviterName: req.user.name,
    tripName: trip.name,
    inviteCode: trip.inviteCode,
  });

  const account = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const member = await prisma.tripMember.upsert({
    where: { tripId_email: { tripId: trip.id, email } },
    create: {
      tripId: trip.id,
      userId: account ? account.id : null,
      name,
      email,
      role,
      status: account ? "active" : "invited",
      joinedAt: account ? new Date() : null,
    },
    update: { name, role },
    select: { id: true, name: true, email: true, role: true, status: true },
  });

  console.info("Invitation email accepted by Resend for trip " + trip.id + " (message " + accepted.id + ").");
  res.status(201).json({ success: true, member, emailAccepted: true, inviteUrl: accepted.inviteUrl });
}

module.exports = { listTrips, getTrip, createTrip, updateTrip, deleteTrip, joinTrip, inviteMember };
