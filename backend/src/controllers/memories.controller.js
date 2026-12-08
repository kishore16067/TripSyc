const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const HttpError = require("../utils/http-error");
const {
  MEMORIES_UPLOAD_ROOT,
  classifyMediaType,
  resolveSafeMemoryPath,
} = require("../middleware/upload-memory");

function parseTravelDate(val) {
  if (!val) return null;
  const iso = val.length === 10 ? val + "T00:00:00.000Z" : val;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function serializeAlbum(album) {
  const memories = album.memories || [];
  const cover = memories.find((m) => m.mediaType === "photo") || memories[0] || null;
  return {
    id: album.id,
    userId: album.userId,
    tripId: album.tripId || "",
    tripName: album.trip ? album.trip.name : "",
    name: album.name,
    destination: album.destination,
    description: album.description,
    travelDate: album.travelDate ? album.travelDate.toISOString().slice(0, 10) : "",
    memoryCount: album._count ? album._count.memories : memories.length,
    coverMediaUrl: cover ? `/api/memories/${encodeURIComponent(cover.id)}/media` : "",
    coverMediaType: cover ? cover.mediaType : "",
    createdAt: album.createdAt.toISOString(),
    updatedAt: album.updatedAt.toISOString(),
  };
}

function serializeMemory(memory) {
  return {
    id: memory.id,
    userId: memory.userId,
    albumId: memory.albumId,
    albumName: memory.album ? memory.album.name : "",
    mediaUrl: `/api/memories/${encodeURIComponent(memory.id)}/media`,
    originalName: memory.originalName,
    mediaType: memory.mediaType,
    mimeType: memory.mimeType,
    fileSize: memory.fileSize,
    caption: memory.caption,
    description: memory.description,
    destination: memory.destination,
    travelDate: memory.travelDate ? memory.travelDate.toISOString().slice(0, 10) : "",
    createdAt: memory.createdAt.toISOString(),
    updatedAt: memory.updatedAt.toISOString(),
  };
}

async function verifyTripAccessIfSet(tripId, userId) {
  if (!tripId) return null;
  const trip = await prisma.trip.findFirst({
    where: {
      id: tripId,
      OR: [
        { ownerId: userId },
        { members: { some: { userId, status: "active" } } },
      ],
    },
    select: { id: true },
  });
  if (!trip) throw new HttpError(404, "Linked trip not found.");
  return trip.id;
}

function deleteDiskFileQuietly(storagePath) {
  if (!storagePath) return;
  try {
    const abs = resolveSafeMemoryPath(storagePath);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch {
    // Ignore missing file on disk
  }
}

async function listAlbums(req, res) {
  const albums = await prisma.memoryAlbum.findMany({
    where: { userId: req.user.id },
    include: {
      trip: { select: { name: true } },
      _count: { select: { memories: true } },
      memories: {
        select: { id: true, mediaType: true },
        orderBy: { createdAt: "desc" },
        take: 6,
      },
    },
    orderBy: [{ travelDate: "desc" }, { createdAt: "desc" }],
  });
  res.json({ albums: albums.map(serializeAlbum) });
}

async function createAlbum(req, res) {
  const data = req.validatedBody;
  const tripId = await verifyTripAccessIfSet(data.tripId, req.user.id);

  const album = await prisma.memoryAlbum.create({
    data: {
      userId: req.user.id,
      tripId,
      name: data.name,
      destination: data.destination || "",
      description: data.description || "",
      travelDate: parseTravelDate(data.travelDate),
    },
    include: {
      trip: { select: { name: true } },
      _count: { select: { memories: true } },
    },
  });
  res.status(201).json({ album: serializeAlbum(album) });
}

async function updateAlbum(req, res) {
  const existing = await prisma.memoryAlbum.findFirst({
    where: { id: req.params.albumId, userId: req.user.id },
  });
  if (!existing) throw new HttpError(404, "Album not found.");

  const data = req.validatedBody;
  const tripId = data.tripId !== undefined ? await verifyTripAccessIfSet(data.tripId, req.user.id) : existing.tripId;

  const updated = await prisma.memoryAlbum.update({
    where: { id: existing.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.destination !== undefined ? { destination: data.destination } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.travelDate !== undefined ? { travelDate: parseTravelDate(data.travelDate) } : {}),
      tripId,
    },
    include: {
      trip: { select: { name: true } },
      _count: { select: { memories: true } },
      memories: {
        select: { id: true, mediaType: true },
        orderBy: { createdAt: "desc" },
        take: 6,
      },
    },
  });
  res.json({ album: serializeAlbum(updated) });
}

async function deleteAlbum(req, res) {
  const album = await prisma.memoryAlbum.findFirst({
    where: { id: req.params.albumId, userId: req.user.id },
    include: { memories: { select: { storagePath: true } } },
  });
  if (!album) throw new HttpError(404, "Album not found.");

  await prisma.memoryAlbum.delete({ where: { id: album.id } });
  for (const m of album.memories) {
    deleteDiskFileQuietly(m.storagePath);
  }
  res.json({ success: true });
}

async function listMemories(req, res) {
  const albumId = typeof req.query.albumId === "string" ? req.query.albumId.trim() : "";
  const mediaType = typeof req.query.mediaType === "string" ? req.query.mediaType.trim() : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  const memories = await prisma.travelMemory.findMany({
    where: {
      userId: req.user.id,
      ...(albumId ? { albumId } : {}),
      ...(mediaType === "photo" || mediaType === "video" ? { mediaType } : {}),
    },
    include: { album: { select: { name: true } } },
    orderBy: [{ travelDate: "desc" }, { createdAt: "desc" }],
  });

  const filtered = q
    ? memories.filter(
        (m) =>
          m.caption.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          m.destination.toLowerCase().includes(q) ||
          (m.album && m.album.name.toLowerCase().includes(q))
      )
    : memories;

  res.json({ memories: filtered.map(serializeMemory) });
}

async function uploadMemories(req, res) {
  const files = Array.isArray(req.files) ? req.files : [];
  const cleanupFiles = () => {
    for (const file of files) {
      try {
        if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch {
        // Ignore cleanup failure
      }
    }
  };

  if (!files.length) {
    throw new HttpError(400, "Please choose at least one photo or video to upload.");
  }

  try {
    const body = req.body || {};
    const requestedAlbumId = typeof body.albumId === "string" ? body.albumId.trim() : "";
    const newAlbumName = typeof body.newAlbumName === "string" ? body.newAlbumName.trim() : "";
    const tripId = await verifyTripAccessIfSet(typeof body.tripId === "string" ? body.tripId.trim() : "", req.user.id);
    const caption = typeof body.caption === "string" ? body.caption.trim().slice(0, 240) : "";
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 2000) : "";
    const destination = typeof body.destination === "string" ? body.destination.trim().slice(0, 160) : "";
    const travelDate = parseTravelDate(typeof body.travelDate === "string" ? body.travelDate.trim() : "");

    let album = null;
    if (requestedAlbumId) {
      album = await prisma.memoryAlbum.findFirst({
        where: { id: requestedAlbumId, userId: req.user.id },
      });
      if (!album) {
        cleanupFiles();
        throw new HttpError(404, "Selected album not found.");
      }
    } else if (newAlbumName) {
      album = await prisma.memoryAlbum.create({
        data: {
          userId: req.user.id,
          tripId,
          name: newAlbumName.slice(0, 120),
          destination,
          travelDate,
        },
      });
    } else {
      album = await prisma.memoryAlbum.findFirst({
        where: { userId: req.user.id },
        orderBy: { createdAt: "desc" },
      });
      if (!album) {
        album = await prisma.memoryAlbum.create({
          data: {
            userId: req.user.id,
            tripId,
            name: destination ? `${destination} Memories` : "My Travel Memories",
            destination,
            travelDate,
          },
        });
      }
    }

    const createdRecords = await prisma.$transaction(async (tx) => {
      const out = [];
      for (const file of files) {
        const memoryId = crypto.randomUUID();
        const mediaType = classifyMediaType(file.mimetype);
        if (!mediaType) {
          throw new HttpError(400, "Unsupported media file type.");
        }
        const relativePath = path.relative(MEMORIES_UPLOAD_ROOT, file.path).replace(/\\/g, "/");
        const baseName = path.basename(file.originalname || "", path.extname(file.originalname || "")).replace(/[_-]+/g, " ").trim();
        const itemCaption = caption || baseName.slice(0, 120) || (mediaType === "video" ? "Travel video" : "Travel photo");

        const rec = await tx.travelMemory.create({
          data: {
            id: memoryId,
            userId: req.user.id,
            albumId: album.id,
            storagePath: relativePath,
            mediaUrl: `/api/memories/${encodeURIComponent(memoryId)}/media`,
            originalName: String(file.originalname || "").slice(0, 200),
            mediaType,
            mimeType: file.mimetype,
            fileSize: file.size,
            caption: itemCaption,
            description,
            destination: destination || album.destination || "",
            travelDate: travelDate || album.travelDate || null,
          },
          include: { album: { select: { name: true } } },
        });
        out.push(rec);
      }
      return out;
    });

    res.status(201).json({
      albumId: album.id,
      memories: createdRecords.map(serializeMemory),
    });
  } catch (error) {
    cleanupFiles();
    throw error;
  }
}

async function updateMemory(req, res) {
  const existing = await prisma.travelMemory.findFirst({
    where: { id: req.params.memoryId, userId: req.user.id },
  });
  if (!existing) throw new HttpError(404, "Memory not found.");

  const data = req.validatedBody;
  if (data.albumId && data.albumId !== existing.albumId) {
    const targetAlbum = await prisma.memoryAlbum.findFirst({
      where: { id: data.albumId, userId: req.user.id },
      select: { id: true },
    });
    if (!targetAlbum) throw new HttpError(404, "Target album not found.");
  }

  const updated = await prisma.travelMemory.update({
    where: { id: existing.id },
    data: {
      ...(data.albumId !== undefined ? { albumId: data.albumId } : {}),
      ...(data.caption !== undefined ? { caption: data.caption } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.destination !== undefined ? { destination: data.destination } : {}),
      ...(data.travelDate !== undefined ? { travelDate: parseTravelDate(data.travelDate) } : {}),
    },
    include: { album: { select: { name: true } } },
  });

  res.json({ memory: serializeMemory(updated) });
}

async function deleteMemory(req, res) {
  const existing = await prisma.travelMemory.findFirst({
    where: { id: req.params.memoryId, userId: req.user.id },
  });
  if (!existing) throw new HttpError(404, "Memory not found.");

  await prisma.travelMemory.delete({ where: { id: existing.id } });
  deleteDiskFileQuietly(existing.storagePath);
  res.json({ success: true });
}

async function streamMedia(req, res) {
  const memory = await prisma.travelMemory.findFirst({
    where: { id: req.params.memoryId, userId: req.user.id },
  });
  if (!memory) throw new HttpError(404, "Memory not found.");

  const filePath = resolveSafeMemoryPath(memory.storagePath);
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    throw new HttpError(404, "Media file not found on disk.");
  }

  const fileSize = stat.size;
  const range = req.headers.range;
  res.setHeader("Content-Type", memory.mimeType);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "private, max-age=3600");

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.setHeader("Content-Range", `bytes */${fileSize}`);
      return res.status(416).end();
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (start > end || start >= fileSize) {
      res.setHeader("Content-Range", `bytes */${fileSize}`);
      return res.status(416).end();
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
    res.setHeader("Content-Length", String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", String(fileSize));
  fs.createReadStream(filePath).pipe(res);
}

module.exports = {
  listAlbums,
  createAlbum,
  updateAlbum,
  deleteAlbum,
  listMemories,
  uploadMemories,
  updateMemory,
  deleteMemory,
  streamMedia,
};
