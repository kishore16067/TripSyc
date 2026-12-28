const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../src/app");
const prisma = require("../src/config/prisma");

test("hidden gems API lists, filters, fetches by id, and requires auth for submission", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const listRes = await fetch(`${baseUrl}/api/hidden-gems?q=test&budget=low`);
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.ok(Array.isArray(listJson.gems));

  const missingRes = await fetch(`${baseUrl}/api/hidden-gems/non-existent-id`);
  assert.equal(missingRes.status, 404);

  const unauthPost = await fetch(`${baseUrl}/api/hidden-gems`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test Gem", country: "India", description: "A quiet valley with pine forests and trails." }),
  });
  assert.equal(unauthPost.status, 401);

  await prisma.$disconnect();
});
