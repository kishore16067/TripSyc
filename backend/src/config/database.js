const fs = require("node:fs");
const path = require("node:path");

// The whole database is ONE file inside the project: backend/database/tripsyc.db
const databaseDirectory = path.join(__dirname, "../../database");
fs.mkdirSync(databaseDirectory, { recursive: true });

const databaseFile = path.join(databaseDirectory, "tripsyc.db").replace(/\\/g, "/");

module.exports = { databaseFile, databaseUrl: "file:" + databaseFile };
