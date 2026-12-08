const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3");
const { PrismaClient } = require("@prisma/client");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

const { databaseUrl } = require("../src/config/database");

const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
const prisma = new PrismaClient({ adapter });
const projectRoot = path.resolve(__dirname, "../../");

function readDataset(fileName, property) {
  const context = { window: {} };
  const source = fs.readFileSync(path.join(projectRoot, "data", fileName), "utf8");
  vm.runInNewContext(source, context, { filename: fileName, timeout: 5000 });
  return context.window[property];
}

function buildDestinations() {
  const destinations = [];
  for (const region of readDataset("india.js", "TS_INDIA")) {
    for (const entry of region.d.split("|")) {
      const separator = entry.lastIndexOf(":");
      const name = entry.slice(0, separator).trim();
      const tags = entry.slice(separator + 1).trim();
      destinations.push({
        id: `india|${region.n}|${name}`,
        name,
        country: "India",
        region: region.n,
        kind: region.ut ? "Union Territory" : "State",
        bestSeason: region.best || "",
        costTier: String(region.tier || ""),
        tags: Array.from(tags),
      });
    }
  }
  for (const continent of readDataset("world.js", "TS_WORLD")) {
    for (const country of continent.countries) {
      for (const entry of country.d.split("|")) {
        const separator = entry.lastIndexOf(":");
        const name = entry.slice(0, separator).trim();
        const tags = entry.slice(separator + 1).trim();
        destinations.push({
          id: `world|${continent.cont}|${country.n}|${name}`,
          name,
          country: country.n,
          region: continent.cont,
          kind: "Country",
          bestSeason: country.best || "",
          costTier: String(country.tier || ""),
          tags: Array.from(tags),
        });
      }
    }
  }
  return destinations;
}

async function seed() {
  const destinations = buildDestinations();
  const existing = new Set((await prisma.destination.findMany({ select: { id: true } })).map((item) => item.id));
  const fresh = destinations.filter((item) => !existing.has(item.id));
  for (let index = 0; index < fresh.length; index += 100) {
    await prisma.destination.createMany({ data: fresh.slice(index, index + 100) });
  }
  console.log(`Seeded ${destinations.length} destination catalogue entries.`);
}

seed()
  .catch((error) => {
    console.error("Could not seed Tripsyc database:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
