const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");

const { serializeSavedStay } = require("./stays.service");

const tripIncludes = {
  members: true,
  stops: { orderBy: [{ day: "asc" }, { time: "asc" }] },
  ideas: { include: { votes: true }, orderBy: { createdAt: "asc" } },
  polls: { include: { options: { include: { votes: true } } }, orderBy: { createdAt: "asc" } },
  expenses: { include: { shares: true }, orderBy: { date: "asc" } },
  packingItems: { orderBy: { createdAt: "asc" } },
  tasks: { orderBy: { createdAt: "asc" } },
  announcements: { orderBy: { createdAt: "asc" } },
  checklist: true,
  travelDetails: { orderBy: { startAt: "asc" } },
  savedStays: { orderBy: { createdAt: "desc" } },
};

function dateOnly(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function timestamp(value) {
  return value ? value.getTime() : Date.now();
}

function serializeTrip(record) {
  const checks = Object.fromEntries(record.checklist.map((item) => [item.name, item.done]));
  return {
    id: record.id,
    name: record.name,
    from: record.country,
    to: record.destination,
    start: dateOnly(record.startDate),
    end: dateOnly(record.endDate),
    size: record.groupSize,
    tier: record.tier,
    budget: Number(record.budget),
    moods: record.moods,
    perm: record.permissions,
    notes: record.notes,
    plannerPlan: record.plannerData ? JSON.parse(record.plannerData) : null,
    code: record.inviteCode,
    created: timestamp(record.createdAt),
    crew: record.members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      status: member.status,
    })),
    stops: record.stops.map((stop) => ({
      id: stop.id,
      day: stop.day,
      time: stop.time,
      what: stop.activity,
      notes: stop.notes,
    })),
    ideas: record.ideas.map((idea) => ({
      id: idea.id,
      title: idea.text,
      type: idea.category,
      by: idea.author,
      voters: idea.votes.map((vote) => vote.voter),
    })),
    polls: record.polls.map((poll) => ({
      id: poll.id,
      question: poll.question,
      category: poll.category,
      options: poll.options.map((option) => ({
        id: option.id,
        text: option.text,
        voters: option.votes.map((vote) => vote.voter),
      })),
    })),
    expenses: record.expenses.map((expense) => ({
      id: expense.id,
      isStayExpense: expense.id.startsWith("stay-expense-"),
      what: expense.title,
      amount: Number(expense.amount),
      paidBy: expense.paidBy,
      category: expense.category,
      at: timestamp(expense.date || expense.createdAt),
      shares: Object.fromEntries(expense.shares.map((share) => [share.member, Number(share.amount)])),
    })),
    packing: record.packingItems.map((item) => ({
      id: item.id,
      item: item.name,
      category: item.category,
      done: item.packed,
    })),
    tasks: record.tasks.map((task) => ({
      id: task.id,
      title: task.text,
      assignee: task.assignee,
      done: task.done,
      at: timestamp(task.createdAt),
    })),
    announcements: record.announcements.map((announcement) => ({
      id: announcement.id,
      text: announcement.text,
      by: announcement.author,
      at: timestamp(announcement.createdAt),
    })),
    checks,
    travelDetails: record.travelDetails.map((detail) => ({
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
    })),
    savedStays: (record.savedStays || []).map(serializeSavedStay),
  };
}

function toDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toTimestamp(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? new Date(parsed) : new Date();
}

function cleanString(value, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

async function writeTrip(tx, ownerId, input) {
  const existing = await tx.trip.findUnique({ where: { id: input.id }, select: { ownerId: true } });
  let canManageMembers = !existing;
  if (existing && existing.ownerId !== ownerId) {
    const membership = await tx.tripMember.findFirst({
      where: { tripId: input.id, userId: ownerId, status: "active" },
      select: { role: true, trip: { select: { permissions: true } } },
    });
    if (!membership || (
      membership.trip.permissions === "admins" && !["organizer", "organiser"].includes(membership.role)
    )) {
      throw new HttpError(403, "You do not have permission to modify this trip.");
    }
  } else {
    canManageMembers = true;
  }

  const crew = [];
  const seenEmails = new Set();
  for (const member of input.crew || []) {
    const email = cleanString(member.email).toLowerCase();
    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    crew.push({
      id: crypto.randomUUID(),
      name: cleanString(member.name),
      email,
      role: cleanString(member.role, "member"),
      status: "invited",
    });
  }
  const accounts = canManageMembers && crew.length
    ? await tx.user.findMany({ where: { email: { in: crew.map((member) => member.email) } }, select: { id: true, email: true } })
    : [];
  const accountsByEmail = new Map(accounts.map((account) => [account.email, account.id]));
  for (const member of crew) {
    const userId = accountsByEmail.get(member.email);
    if (userId) {
      member.userId = userId;
      member.status = "active";
      member.joinedAt = new Date();
    }
  }

  const data = {
    name: cleanString(input.name, "Untitled trip"),
    country: cleanString(input.from),
    destination: cleanString(input.to),
    groupSize: input.size || 1,
    startDate: toDate(input.start),
    endDate: toDate(input.end),
    budget: Number(input.budget) || 0,
    currency: "INR",
    tier: cleanString(input.tier, "mid-range"),
    moods: Array.isArray(input.moods) ? input.moods.map((mood) => cleanString(mood)).filter(Boolean) : [],
    permissions: cleanString(input.perm, "everyone"),
    inviteCode: cleanString(input.code) || crypto.randomBytes(6).toString("base64url").toUpperCase(),
    notes: cleanString(input.notes),
    plannerData: input.plannerPlan == null ? null : JSON.stringify(input.plannerPlan),
    updatedAt: new Date(),
  };

  const trip = existing
    ? await tx.trip.update({
      where: { id: input.id },
      data: canManageMembers ? data : {
        name: data.name,
        country: data.country,
        destination: data.destination,
        groupSize: data.groupSize,
        startDate: data.startDate,
        endDate: data.endDate,
        budget: data.budget,
        tier: data.tier,
        moods: data.moods,
        notes: data.notes,
        updatedAt: data.updatedAt,
      },
    })
    : await tx.trip.create({ data: { id: input.id, ownerId, createdAt: toTimestamp(input.created), ...data } });

  const savedStays = await tx.savedStay.findMany({
    where: { tripId: trip.id },
    select: { id: true, travelDetailId: true },
  });
  const stayExpenseIds = new Set(savedStays.map((stay) => `stay-expense-${stay.id}`));
  const stayTravelDetailIds = new Set(savedStays.map((stay) => stay.travelDetailId).filter(Boolean));

  await Promise.all([
    canManageMembers ? tx.tripMember.deleteMany({ where: { tripId: trip.id } }) : Promise.resolve(),
    tx.itineraryStop.deleteMany({ where: { tripId: trip.id } }),
    tx.tripIdea.deleteMany({ where: { tripId: trip.id } }),
    tx.tripPoll.deleteMany({ where: { tripId: trip.id } }),
    tx.expense.deleteMany({
      where: { tripId: trip.id, ...(stayExpenseIds.size ? { id: { notIn: [...stayExpenseIds] } } : {}) },
    }),
    tx.packingItem.deleteMany({ where: { tripId: trip.id } }),
    tx.tripTask.deleteMany({ where: { tripId: trip.id } }),
    tx.tripAnnouncement.deleteMany({ where: { tripId: trip.id } }),
    tx.tripChecklistItem.deleteMany({ where: { tripId: trip.id } }),
    tx.tripTravelDetail.deleteMany({
      where: { tripId: trip.id, ...(stayTravelDetailIds.size ? { id: { notIn: [...stayTravelDetailIds] } } : {}) },
    }),
  ]);

  if (canManageMembers && crew.length) {
    await tx.tripMember.createMany({ data: crew.map((member) => ({ ...member, tripId: trip.id })) });
  }
  if (input.stops && input.stops.length) {
    await tx.itineraryStop.createMany({
      data: input.stops.map((stop) => ({
        id: stop.id,
        tripId: trip.id,
        day: stop.day || 1,
        time: cleanString(stop.time),
        activity: cleanString(stop.what, "Planned stop"),
        notes: cleanString(stop.notes),
      })),
    });
  }
  for (const idea of input.ideas || []) {
    await tx.tripIdea.create({
      data: {
        id: idea.id,
        tripId: trip.id,
        text: cleanString(idea.title, "Trip idea"),
        category: cleanString(idea.type, "activity"),
        author: cleanString(idea.by),
        votes: { create: [...new Set(idea.voters || [])].map((voter) => ({ voter })) },
      },
    });
  }
  for (const poll of input.polls || []) {
    await tx.tripPoll.create({
      data: {
        id: poll.id,
        tripId: trip.id,
        question: cleanString(poll.question, "Trip poll"),
        category: cleanString(poll.category, "general"),
        options: {
          create: (poll.options || []).map((option) => ({
            id: option.id || crypto.randomUUID(),
            text: cleanString(option.text, "Option"),
            votes: { create: [...new Set(option.voters || [])].map((voter) => ({ voter })) },
          })),
        },
      },
    });
  }
  for (const expense of input.expenses || []) {
    if (stayExpenseIds.has(expense.id)) continue;
    await tx.expense.create({
      data: {
        id: expense.id,
        tripId: trip.id,
        title: cleanString(expense.what, "Expense"),
        amount: Number(expense.amount) || 0,
        currency: "INR",
        category: cleanString(expense.category, "miscellaneous"),
        paidBy: cleanString(expense.paidBy),
        date: toTimestamp(expense.at),
        shares: {
          create: Object.entries(expense.shares || {}).map(([member, amount]) => ({
            member,
            amount: Number(amount) || 0,
          })),
        },
      },
    });
  }
  if (input.packing && input.packing.length) {
    await tx.packingItem.createMany({
      data: input.packing.map((item) => ({
        id: item.id,
        tripId: trip.id,
        name: cleanString(item.item, "Packing item"),
        category: cleanString(item.category, "Other"),
        packed: Boolean(item.done),
      })),
    });
  }
  if (input.tasks && input.tasks.length) {
    await tx.tripTask.createMany({
      data: input.tasks.map((task) => ({
        id: task.id,
        tripId: trip.id,
        text: cleanString(task.title, "Trip task"),
        assignee: cleanString(task.assignee),
        done: Boolean(task.done),
        createdAt: toTimestamp(task.at),
      })),
    });
  }
  if (input.announcements && input.announcements.length) {
    await tx.tripAnnouncement.createMany({
      data: input.announcements.map((announcement) => ({
        id: announcement.id,
        tripId: trip.id,
        text: cleanString(announcement.text, "Trip update"),
        author: cleanString(announcement.by),
        createdAt: toTimestamp(announcement.at),
      })),
    });
  }
  const checks = Object.entries(input.checks || {});
  if (checks.length) {
    await tx.tripChecklistItem.createMany({
      data: checks.map(([name, done]) => ({ id: crypto.randomUUID(), tripId: trip.id, name, done })),
    });
  }
  if (input.travelDetails && input.travelDetails.length) {
    const manualTravelDetails = input.travelDetails.filter((detail) => !stayTravelDetailIds.has(detail.id));
    if (manualTravelDetails.length) await tx.tripTravelDetail.createMany({
      data: manualTravelDetails.map((detail) => ({
        id: detail.id,
        tripId: trip.id,
        type: detail.type,
        title: cleanString(detail.title),
        provider: cleanString(detail.provider),
        from: cleanString(detail.from),
        to: cleanString(detail.to),
        reference: cleanString(detail.reference),
        startAt: toDate(detail.startAt),
        endAt: toDate(detail.endAt),
        amount: detail.amount === undefined ? null : detail.amount,
        currency: cleanString(detail.currency, "INR"),
        notes: cleanString(detail.notes),
      })),
    });
  }
}

async function getState(user) {
  const [trips, account] = await Promise.all([
    prisma.trip.findMany({
    where: {
      OR: [
        { ownerId: user.id },
        { members: { some: { userId: user.id, status: "active" } } },
      ],
    },
    include: tripIncludes,
    orderBy: { updatedAt: "desc" },
    }),
    prisma.user.findUnique({ where: { id: user.id }, select: { currentTripId: true } }),
  ]);
  const currentId = account && account.currentTripId;
  const current = trips.some((trip) => trip.id === currentId) ? currentId : (trips[0] ? trips[0].id : null);
  return {
    trips: trips.map((trip) => ({ ...serializeTrip(trip), owned: trip.ownerId === user.id })),
    current,
    user,
  };
}

async function saveState(user, input) {
  const tripIds = input.trips.map((trip) => trip.id);
  if (new Set(tripIds).size !== tripIds.length) {
    throw new HttpError(400, "Trip ids must be unique.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.trip.deleteMany({
      where: { ownerId: user.id, ...(tripIds.length ? { id: { notIn: tripIds } } : {}) },
    });
    for (const trip of input.trips) await writeTrip(tx, user.id, trip);
    await tx.user.update({
      where: { id: user.id },
      data: { currentTripId: input.current && tripIds.includes(input.current) ? input.current : null },
    });
  });
  return { success: true };
}

async function saveStateWithClient(tx, user, input) {
  const tripIds = input.trips.map((trip) => trip.id);
  if (new Set(tripIds).size !== tripIds.length) {
    throw new HttpError(400, "Trip ids must be unique.");
  }
  for (const trip of input.trips) await writeTrip(tx, user.id, trip);
  await tx.user.update({
    where: { id: user.id },
    data: { currentTripId: input.current && tripIds.includes(input.current) ? input.current : null },
  });
}

module.exports = { getState, saveState, saveStateWithClient, serializeTrip, tripIncludes, writeTrip };
