const express = require("express");
const requireAuth = require("../middleware/auth");
const validateBody = require("../middleware/validate");
const { uploadMemoryFiles } = require("../middleware/upload-memory");
const { albumCreateSchema, albumUpdateSchema, memoryUpdateSchema } = require("../schemas/memory.schema");
const controller = require("../controllers/memories.controller");

const router = express.Router();

router.use(requireAuth);

router.get("/albums", controller.listAlbums);
router.post("/albums", validateBody(albumCreateSchema), controller.createAlbum);
router.patch("/albums/:albumId", validateBody(albumUpdateSchema), controller.updateAlbum);
router.delete("/albums/:albumId", controller.deleteAlbum);

router.get("/", controller.listMemories);
router.post("/", uploadMemoryFiles, controller.uploadMemories);
router.get("/:memoryId/media", controller.streamMedia);
router.patch("/:memoryId", validateBody(memoryUpdateSchema), controller.updateMemory);
router.delete("/:memoryId", controller.deleteMemory);

module.exports = router;
