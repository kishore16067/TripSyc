const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");
const { searchStaysQuerySchema } = require("../schemas/stay.schema");
const { searchStays, serializeSavedStay } = require("../services/stays.service");

async function assertTripEditable(tripId, userId) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: { members: true },
  });
  if (!trip) throw new HttpError(404, "Trip not found.");

  const isOwner = trip.ownerId === userId;
  const member = trip.members.find((m) => m.userId === userId && m.status === "active");
  if (!isOwner && !member) throw new HttpError(404, "Trip not found.");

  const canEdit =
    isOwner || (member && (trip.permissions !== "admins" || ["organizer", "organiser"].includes(member.role)));
  if (!canEdit) throw new HttpError(403, "You do not have permission to change this trip.");
  return trip;
}

async function search(req, res) {
  const parsed = searchStaysQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid stay search parameters.",
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  const result = await searchStays(parsed.data);
  res.json(result);
}

async function listSaved(req, res) {
  const tripId = typeof req.query.tripId === "string" ? req.query.tripId.trim() : "";
  const where = {
    trip: {
      OR: [
        { ownerId: req.user.id },
        { members: { some: { userId: req.user.id, status: "active" } } },
      ],
    },
    ...(tripId ? { tripId } : {}),
  };

  const saved = await prisma.savedStay.findMany({
    where,
    include: { trip: { select: { id: true, name: true, destination: true } } },
    orderBy: { createdAt: "desc" },
  });

  res.json({
    stays: saved.map((entry) => ({
      ...serializeSavedStay(entry),
      tripName: entry.trip ? entry.trip.name : "",
    })),
  });
}

async function saveStay(req, res) {
  const data = req.validatedBody;
  const trip = await assertTripEditable(data.tripId, req.user.id);
  const payerName = trip.members.find((member) => member.userId === req.user.id && member.status === "active")?.name || req.user.name;
  const participants = [...new Set([
    payerName,
    ...trip.members.filter((member) => member.status === "active").map((member) => member.name.trim()).filter(Boolean),
  ])];

  const checkInDate = data.checkIn ? new Date(data.checkIn.slice(0, 10) + "T14:00:00Z") : null;
  const checkOutDate = data.checkOut ? new Date(data.checkOut.slice(0, 10) + "T11:00:00Z") : null;
  const validCheckIn = checkInDate && !Number.isNaN(checkInDate.getTime()) ? checkInDate : null;
  const validCheckOut = checkOutDate && !Number.isNaN(checkOutDate.getTime()) ? checkOutDate : null;
  const totalPrice = Math.round(data.pricePerNight * data.nights * 100) / 100;

  const { saved, travelDetail } = await prisma.$transaction(async (tx) => {
    const existing = await tx.savedStay.findUnique({
      where: { tripId_externalId: { tripId: data.tripId, externalId: data.externalId } },
    });

    const detailId = (existing && existing.travelDetailId) || crypto.randomUUID();
    const noteParts = [
      data.category,
      `${data.nights} night${data.nights === 1 ? "" : "s"} · ${data.rooms} room${data.rooms === 1 ? "" : "s"} · ${data.adults} adult${data.adults === 1 ? "" : "s"}`,
      data.phone ? `Phone: ${data.phone}` : "",
      data.notes || "",
    ].filter(Boolean);

    const detail = await tx.tripTravelDetail.upsert({
      where: { id: detailId },
      create: {
        id: detailId,
        tripId: data.tripId,
        type: "accommodation",
        title: data.name,
        provider: data.category,
        from: data.destination,
        to: data.address,
        reference: data.bookingUrl || data.website || "",
        startAt: validCheckIn,
        endAt: validCheckOut,
        amount: totalPrice,
        currency: data.currency,
        notes: noteParts.join(" · ").slice(0, 2000),
      },
      update: {
        title: data.name,
        provider: data.category,
        from: data.destination,
        to: data.address,
        reference: data.bookingUrl || data.website || "",
        startAt: validCheckIn,
        endAt: validCheckOut,
        amount: totalPrice,
        currency: data.currency,
        notes: noteParts.join(" · ").slice(0, 2000),
      },
    });

    const upserted = await tx.savedStay.upsert({
      where: { tripId_externalId: { tripId: data.tripId, externalId: data.externalId } },
      create: {
        tripId: data.tripId,
        userId: req.user.id,
        externalId: data.externalId,
        name: data.name,
        category: data.category,
        destination: data.destination,
        address: data.address,
        imageUrl: data.imageUrl,
        pricePerNight: data.pricePerNight,
        nights: data.nights,
        adults: data.adults,
        rooms: data.rooms,
        totalPrice,
        currency: data.currency,
        rating: data.rating ?? null,
        reviewCount: data.reviewCount,
        facilities: data.facilities,
        nearbyAttraction: data.nearbyAttraction,
        distanceKm: data.distanceKm ?? null,
        phone: data.phone,
        website: data.website,
        bookingUrl: data.bookingUrl,
        checkIn: validCheckIn,
        checkOut: validCheckOut,
        sourceType: data.sourceType,
        notes: data.notes,
        travelDetailId: detail.id,
      },
      update: {
        name: data.name,
        category: data.category,
        destination: data.destination,
        address: data.address,
        imageUrl: data.imageUrl,
        pricePerNight: data.pricePerNight,
        nights: data.nights,
        adults: data.adults,
        rooms: data.rooms,
        totalPrice,
        currency: data.currency,
        rating: data.rating ?? null,
        reviewCount: data.reviewCount,
        facilities: data.facilities,
        nearbyAttraction: data.nearbyAttraction,
        distanceKm: data.distanceKm ?? null,
        phone: data.phone,
        website: data.website,
        bookingUrl: data.bookingUrl,
        checkIn: validCheckIn,
        checkOut: validCheckOut,
        sourceType: data.sourceType,
        notes: data.notes,
        travelDetailId: detail.id,
      },
    });

    const totalCents = Math.round(totalPrice * 100);
    const baseShare = Math.floor(totalCents / participants.length);
    const remainder = totalCents - baseShare * participants.length;
    const expenseShares = participants.map((member) => ({
      member,
      amount: (baseShare + (member === payerName ? remainder : 0)) / 100,
    }));
    await tx.expense.upsert({
      where: { id: `stay-expense-${upserted.id}` },
      create: {
        id: `stay-expense-${upserted.id}`,
        tripId: data.tripId,
        title: `Accommodation: ${data.name}`,
        amount: totalPrice,
        currency: data.currency,
        category: "accommodation",
        paidBy: payerName,
        date: validCheckIn || new Date(),
        shares: { create: expenseShares },
      },
      update: {
        title: `Accommodation: ${data.name}`,
        amount: totalPrice,
        currency: data.currency,
        category: "accommodation",
        paidBy: payerName,
        date: validCheckIn || new Date(),
        shares: { deleteMany: {}, create: expenseShares },
      },
    });

    return { saved: upserted, travelDetail: detail };
  });

  res.status(201).json({
    stay: serializeSavedStay(saved),
    travelDetail: {
      id: travelDetail.id,
      type: travelDetail.type,
      title: travelDetail.title,
      provider: travelDetail.provider,
      from: travelDetail.from,
      to: travelDetail.to,
      reference: travelDetail.reference,
      startAt: travelDetail.startAt ? travelDetail.startAt.toISOString() : "",
      endAt: travelDetail.endAt ? travelDetail.endAt.toISOString() : "",
      amount: travelDetail.amount === null ? null : Number(travelDetail.amount),
      currency: travelDetail.currency,
      notes: travelDetail.notes,
    },
  });
}

async function removeSaved(req, res) {
  const existing = await prisma.savedStay.findUnique({ where: { id: req.params.savedStayId } });
  if (!existing) throw new HttpError(404, "Saved stay not found.");
  await assertTripEditable(existing.tripId, req.user.id);

  await prisma.$transaction(async (tx) => {
    await tx.savedStay.delete({ where: { id: existing.id } });
    await tx.expense.deleteMany({ where: { id: `stay-expense-${existing.id}`, tripId: existing.tripId } });
    if (existing.travelDetailId) {
      await tx.tripTravelDetail.deleteMany({
        where: { id: existing.travelDetailId, tripId: existing.tripId },
      });
    }
  });

  res.json({ success: true });
}

async function listReviews(req, res) {
  const stayId = req.params.stayId;
  const reviews = await prisma.stayReview.findMany({
    where: { stayId },
    orderBy: { createdAt: "desc" },
  });
  const count = reviews.length;
  const rating = count ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10 : null;
  res.json({
    stayId,
    rating,
    reviewCount: count,
    reviews: reviews.map((r) => ({
      id: r.id,
      authorName: r.authorName,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

async function createReview(req, res) {
  const stayId = req.params.stayId;
  const data = req.validatedBody;
  const review = await prisma.stayReview.create({
    data: {
      stayId,
      stayName: data.stayName || "Stay",
      destination: data.destination || "",
      userId: req.user.id,
      authorName: req.user.name,
      rating: data.rating,
      comment: data.comment,
    },
  });

  const all = await prisma.stayReview.findMany({
    where: { stayId },
    orderBy: { createdAt: "desc" },
  });
  const count = all.length;
  const avg = Math.round((all.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10;

  res.status(201).json({
    review: {
      id: review.id,
      authorName: review.authorName,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt.toISOString(),
    },
    rating: avg,
    reviewCount: count,
    reviews: all.map((r) => ({
      id: r.id,
      authorName: r.authorName,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

module.exports = {
  search,
  listSaved,
  saveStay,
  removeSaved,
  listReviews,
  createReview,
};
