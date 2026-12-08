function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
    ? error.status
    : 500;
  let message = status === 500 ? "Internal server error." : (error.message || "Request failed.");
  if (error.name === "MulterError") {
    status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    message = error.code === "LIMIT_FILE_SIZE"
      ? "Uploaded file exceeds the 50 MB size limit."
      : (error.message || "File upload failed.");
  } else if (error.code === "P2002") {
    status = 409;
    message = "A record with the same unique value already exists.";
  } else if (error.code === "P2025") {
    status = 404;
    message = "The requested record was not found.";
  }
  if (status === 500) console.error("Request failed:", error);

  res.status(status).json({ error: message });
}

module.exports = errorHandler;
