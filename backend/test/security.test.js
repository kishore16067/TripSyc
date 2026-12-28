const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../src/app");

test("static file allowlist blocks sensitive paths, traversal, and unlisted JS while serving public assets", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const blockedPaths = [
    "/backend/src/app.js",
    "/backend/package.json",
    "/backend/database/tripsyc.db",
    "/.env",
    "/backend/.env",
    "/.env.example",
    "/render.yaml",
    "/docker-compose.yml",
    "/package-lock.json",
    "/README.md",
    "/PROJECT_AUDIT.md",
    "/env.js",
    "/email.service.js",
    "/trips.controller.js",
    "/..%2fbackend/src/app.js",
    "/%2eenv",
    "/assets/../backend/src/app.js",
  ];

  for (const p of blockedPaths) {
    const res = await fetch(`${baseUrl}${p}`);
    assert.equal(res.status, 404, `Expected 404 for blocked path: ${p}`);
  }

  const allowedPaths = [
    "/",
    "/dashboard.html",
    "/style.css",
    "/api-config.js",
    "/assets/travel-landscape.svg",
    "/data/india.js",
  ];

  for (const p of allowedPaths) {
    const res = await fetch(`${baseUrl}${p}`);
    assert.equal(res.status, 200, `Expected 200 for allowed path: ${p}`);
  }
});
