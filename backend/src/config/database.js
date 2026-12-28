const fs = require("node:fs");
const path = require("node:path");

// Determine database directory: use persistent disk on Render, local folder otherwise
const isRender = process.env.RENDER === "true" || process.env.RENDER_SERVICE_ID;
const databaseDirectory = isRender
  ? "/opt/render/project/backend/database"
  : path.join(__dirname, "../../database");

fs.mkdirSync(databaseDirectory, { recursive: true });

const databaseFile = path.join(databaseDirectory, "tripsyc.db").replace(/\\/g, "/");

module.exports = { databaseFile, databaseUrl: "file:" + databaseFile };
