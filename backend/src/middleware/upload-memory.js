const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const multer = require("multer");
const HttpError = require("../utils/http-error");

const MEMORIES_UPLOAD_ROOT = path.resolve(__dirname, "../../uploads/memories");
fs.mkdirSync(MEMORIES_UPLOAD_ROOT, { recursive: true });

const PHOTO_MIME_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const VIDEO_MIME_EXT = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
};

const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".mov"]);
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per file
const MAX_FILES_PER_UPLOAD = 12;

function classifyMediaType(mimeType) {
  const mime = String(mimeType || "").toLowerCase();
  if (PHOTO_MIME_EXT[mime]) return "photo";
  if (VIDEO_MIME_EXT[mime]) return "video";
  return null;
}

function safeExtension(file) {
  const mime = String(file.mimetype || "").toLowerCase();
  const rawExt = path.extname(file.originalname || "").toLowerCase();
  if (PHOTO_MIME_EXT[mime]) {
    return [".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(rawExt) ? rawExt : PHOTO_MIME_EXT[mime];
  }
  if (VIDEO_MIME_EXT[mime]) {
    return [".mp4", ".webm", ".mov"].includes(rawExt) ? rawExt : VIDEO_MIME_EXT[mime];
  }
  return "";
}

function resolveSafeMemoryPath(storagePath) {
  const resolved = path.resolve(MEMORIES_UPLOAD_ROOT, String(storagePath || ""));
  const prefix = MEMORIES_UPLOAD_ROOT + path.sep;
  if (!resolved.startsWith(prefix)) {
    throw new HttpError(400, "Invalid media storage path.");
  }
  return resolved;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    if (!req.user || !req.user.id) {
      return cb(new HttpError(401, "Authentication required."));
    }
    const userDir = path.join(MEMORIES_UPLOAD_ROOT, req.user.id);
    fs.mkdirSync(userDir, { recursive: true });
    cb(null, userDir);
  },
  filename(req, file, cb) {
    const ext = safeExtension(file);
    cb(null, crypto.randomUUID() + ext);
  },
});

function fileFilter(req, file, cb) {
  const mediaType = classifyMediaType(file.mimetype);
  const rawExt = path.extname(file.originalname || "").toLowerCase();
  if (!mediaType || (rawExt && !ALLOWED_EXTENSIONS.has(rawExt))) {
    return cb(
      new HttpError(
        400,
        "Unsupported file type. Upload JPEG, PNG, WebP, GIF photos or MP4, WebM, MOV videos."
      )
    );
  }
  cb(null, true);
}

const uploadMemoryFiles = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_UPLOAD,
  },
}).array("files", MAX_FILES_PER_UPLOAD);

module.exports = {
  MEMORIES_UPLOAD_ROOT,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_UPLOAD,
  PHOTO_MIME_EXT,
  VIDEO_MIME_EXT,
  classifyMediaType,
  resolveSafeMemoryPath,
  uploadMemoryFiles,
};
