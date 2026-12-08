const app = require("./src/app");
const prisma = require("./src/config/prisma");
const env = require("./src/config/env");

async function start() {
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    console.error("\nCould not open the Tripsyc database file (backend/database/tripsyc.db).");
    console.error("Have you run the one-time setup?  cd backend  then  npm install  then  npm run db:setup\n");
    throw error;
  }
  return new Promise((resolve, reject) => {
    const server = app.listen(env.PORT, () => {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : env.PORT;
      console.log(`Tripsyc is running at http://localhost:${port}`);
      resolve(server);
    });
    server.once("error", (error) => {
      prisma.$disconnect().catch((disconnectError) => console.error("Could not close the database pool:", disconnectError));
      reject(error);
    });
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Could not start Tripsyc backend:", error);
    process.exitCode = 1;
  });
}

module.exports = { app, start };
