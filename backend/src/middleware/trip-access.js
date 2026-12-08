const prisma = require("../config/prisma");

async function requireTripAccess(req, res, next) {
  try {
    const trip = await prisma.trip.findUnique({
      where: { id: req.params.tripId },
      include: { members: true },
    });
    if (!trip) return res.status(404).json({ error: "Trip not found." });

    const isOwner = trip.ownerId === req.user.id;
    const member = trip.members.find((entry) => entry.userId === req.user.id && entry.status === "active");
    if (!isOwner && !member) return res.status(404).json({ error: "Trip not found." });
    const canEdit = isOwner || (member && (
      trip.permissions !== "admins" || ["organizer", "organiser"].includes(member.role)
    ));
    if (!["GET", "HEAD"].includes(req.method) && !canEdit) {
      return res.status(403).json({ error: "You do not have permission to change this trip." });
    }

    req.trip = trip;
    req.tripIsOwner = isOwner;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = requireTripAccess;
