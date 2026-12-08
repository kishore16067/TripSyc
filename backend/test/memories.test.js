const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const { after, test } = require("node:test");

const prisma = require("../src/config/prisma");
const {
  MEMORIES_UPLOAD_ROOT,
  classifyMediaType,
  resolveSafeMemoryPath,
} = require("../src/middleware/upload-memory");
const {
  albumCreateSchema,
  albumUpdateSchema,
  memoryUpdateSchema,
} = require("../src/schemas/memory.schema");
const memoriesController = require("../src/controllers/memories.controller");

const createdUserIds = [];

function mockRes() {
  const headers = {};
  const chunks = [];
  const stream = new PassThrough();
  stream.on("data", (chunk) => chunks.push(chunk));
  stream.statusCode = 200;
  stream.payload = null;
  stream.headers = headers;
  stream.status = function (code) {
    this.statusCode = code;
    return this;
  };
  stream.setHeader = function (name, val) {
    headers[name.toLowerCase()] = val;
  };
  stream.json = function (body) {
    this.payload = body;
    return this;
  };
  stream.getBuffer = function () {
    return Buffer.concat(chunks);
  };
  return stream;
}

after(async () => {
  if (createdUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    for (const uid of createdUserIds) {
      fs.rmSync(path.join(MEMORIES_UPLOAD_ROOT, uid), { recursive: true, force: true });
    }
  }
  await prisma.$disconnect();
});

test("memory schemas and file validators enforce safe types and paths", () => {
  assert.equal(
    albumCreateSchema.safeParse({
      name: "Madurai Trip 2026",
      destination: "Madurai",
      travelDate: "2026-04-12",
      description: "Temple city weekend",
    }).success,
    true
  );
  assert.equal(albumCreateSchema.safeParse({ name: "" }).success, false);
  assert.equal(albumUpdateSchema.safeParse({ destination: "Kodaikanal" }).success, true);
  assert.equal(memoryUpdateSchema.safeParse({ caption: "Meenakshi Amman Temple" }).success, true);

  assert.equal(classifyMediaType("image/jpeg"), "photo");
  assert.equal(classifyMediaType("image/png"), "photo");
  assert.equal(classifyMediaType("video/mp4"), "video");
  assert.equal(classifyMediaType("video/webm"), "video");
  assert.equal(classifyMediaType("text/html"), null);
  assert.equal(classifyMediaType("application/x-msdownload"), null);

  assert.throws(() => resolveSafeMemoryPath("../escape.jpg"), /Invalid media storage path/);
  assert.throws(() => resolveSafeMemoryPath("../../server.js"), /Invalid media storage path/);
});

test("albums, multi-photo & video uploads, editing, range streaming, persistence across sessions, and user isolation", async () => {
  const uidA = crypto.randomUUID();
  const uidB = crypto.randomUUID();
  const userA = await prisma.user.create({
    data: {
      id: uidA,
      name: "Traveller A",
      email: `mema-${uidA.slice(0, 8)}@example.test`,
      passwordHash: "$2b$12$placeholderhashvalueplaceholderhashvalueplace",
    },
  });
  const userB = await prisma.user.create({
    data: {
      id: uidB,
      name: "Traveller B",
      email: `memb-${uidB.slice(0, 8)}@example.test`,
      passwordHash: "$2b$12$placeholderhashvalueplaceholderhashvalueplace",
    },
  });
  createdUserIds.push(userA.id, userB.id);

  const tripId = `memory-trip-${uidA.slice(0, 8)}`;
  await prisma.trip.create({
    data: {
      id: tripId,
      ownerId: userA.id,
      name: "Madurai Weekend",
      destination: "Madurai",
      inviteCode: `MEM-${uidA.slice(0, 4).toUpperCase()}`,
    },
  });

  // Create album: Madurai Trip 2026
  const albRes = mockRes();
  await memoriesController.createAlbum(
    {
      user: userA,
      validatedBody: {
        name: "Madurai Trip 2026",
        destination: "Madurai",
        description: "Heritage, friends and street food",
        travelDate: "2026-05-10",
        tripId,
      },
    },
    albRes
  );
  assert.equal(albRes.statusCode, 201);
  const albumId = albRes.payload.album.id;
  assert.equal(albRes.payload.album.name, "Madurai Trip 2026");
  assert.equal(albRes.payload.album.tripId, tripId);
  assert.equal(albRes.payload.album.tripName, "Madurai Weekend");
  assert.equal(albRes.payload.album.destination, "Madurai");

  // Prepare real temp files on disk under MEMORIES_UPLOAD_ROOT/userA.id
  const userDir = path.join(MEMORIES_UPLOAD_ROOT, userA.id);
  fs.mkdirSync(userDir, { recursive: true });
  const photoPath1 = path.join(userDir, `${crypto.randomUUID()}.jpg`);
  const photoPath2 = path.join(userDir, `${crypto.randomUUID()}.png`);
  const videoPath = path.join(userDir, `${crypto.randomUUID()}.mp4`);

  const photoBytes1 = Buffer.from("FAKE_JPEG_DATA_MEENAKSHI");
  const photoBytes2 = Buffer.from("FAKE_PNG_DATA_FRIENDS");
  const videoBytes = Buffer.from("0123456789ABCDEF_VIDEO_STREAM_DATA");
  fs.writeFileSync(photoPath1, photoBytes1);
  fs.writeFileSync(photoPath2, photoBytes2);
  fs.writeFileSync(videoPath, videoBytes);

  // Upload multiple photos + a video
  const upRes = mockRes();
  await memoriesController.uploadMemories(
    {
      user: userA,
      files: [
        { path: photoPath1, originalname: "meenakshi.jpg", mimetype: "image/jpeg", size: photoBytes1.length },
        { path: photoPath2, originalname: "friends.png", mimetype: "image/png", size: photoBytes2.length },
        { path: videoPath, originalname: "food_walk.mp4", mimetype: "video/mp4", size: videoBytes.length },
      ],
      body: {
        albumId,
        caption: "Meenakshi Amman Temple",
        description: "Morning visit and street food walk",
        destination: "Madurai",
        travelDate: "2026-05-10",
      },
    },
    upRes
  );
  assert.equal(upRes.statusCode, 201);
  assert.equal(upRes.payload.memories.length, 3);
  const [memPhoto1, memPhoto2, memVideo] = upRes.payload.memories;
  assert.equal(memPhoto1.mediaType, "photo");
  assert.equal(memVideo.mediaType, "video");

  // Simulate logout + re-login: clear sessions & query fresh as userA
  await prisma.session.deleteMany({ where: { userId: userA.id } });
  const listRes = mockRes();
  await memoriesController.listMemories({ user: userA, query: { albumId } }, listRes);
  assert.equal(listRes.payload.memories.length, 3);

  // Security: userB cannot list, edit, stream, or delete userA's memories or album
  const bListRes = mockRes();
  await memoriesController.listMemories({ user: userB, query: {} }, bListRes);
  assert.equal(bListRes.payload.memories.length, 0);

  await assert.rejects(
    () =>
      memoriesController.updateMemory(
        { user: userB, params: { memoryId: memPhoto1.id }, validatedBody: { caption: "Hacked" } },
        mockRes()
      ),
    /Memory not found/
  );
  await assert.rejects(
    () => memoriesController.deleteMemory({ user: userB, params: { memoryId: memPhoto1.id } }, mockRes()),
    /Memory not found/
  );
  await assert.rejects(
    () =>
      memoriesController.streamMedia({ user: userB, params: { memoryId: memPhoto1.id }, headers: {} }, mockRes()),
    /Memory not found/
  );
  await assert.rejects(
    () => memoriesController.deleteAlbum({ user: userB, params: { albumId } }, mockRes()),
    /Album not found/
  );

  // Edit memory
  const editRes = mockRes();
  await memoriesController.updateMemory(
    {
      user: userA,
      params: { memoryId: memVideo.id },
      validatedBody: {
        caption: "Madurai Jigarthanda & street food",
        description: "Evening food walk near temple",
        destination: "Madurai, Tamil Nadu",
      },
    },
    editRes
  );
  assert.equal(editRes.payload.memory.caption, "Madurai Jigarthanda & street food");
  assert.equal(editRes.payload.memory.destination, "Madurai, Tamil Nadu");

  // Stream video with HTTP Range (206 Partial Content)
  const rangeRes = mockRes();
  await new Promise((resolve, reject) => {
    rangeRes.on("finish", resolve);
    rangeRes.on("error", reject);
    memoriesController
      .streamMedia(
        {
          user: userA,
          params: { memoryId: memVideo.id },
          headers: { range: "bytes=0-9" },
        },
        rangeRes
      )
      .catch(reject);
  });
  assert.equal(rangeRes.statusCode, 206);
  assert.equal(rangeRes.headers["content-range"], `bytes 0-9/${videoBytes.length}`);
  assert.equal(rangeRes.getBuffer().toString(), "0123456789");

  // Delete single photo and verify disk file removal
  assert.equal(fs.existsSync(photoPath1), true);
  const delMemRes = mockRes();
  await memoriesController.deleteMemory({ user: userA, params: { memoryId: memPhoto1.id } }, delMemRes);
  assert.equal(delMemRes.payload.success, true);
  assert.equal(fs.existsSync(photoPath1), false);

  // Delete entire album and verify remaining disk files are removed
  assert.equal(fs.existsSync(photoPath2), true);
  assert.equal(fs.existsSync(videoPath), true);
  const delAlbRes = mockRes();
  await memoriesController.deleteAlbum({ user: userA, params: { albumId } }, delAlbRes);
  assert.equal(delAlbRes.payload.success, true);
  assert.equal(fs.existsSync(photoPath2), false);
  assert.equal(fs.existsSync(videoPath), false);
});
