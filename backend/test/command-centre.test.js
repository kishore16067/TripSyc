const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../src/app");

test("GET /api/command-centre/geocode resolves known Indian city from catalog", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const missing = await fetch(`${base}/api/command-centre/geocode`);
  assert.equal(missing.status, 400);

  const res = await fetch(`${base}/api/command-centre/geocode?q=Jaipur`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.source, "catalog");
  assert.ok(Math.abs(body.lat - 26.9124) < 0.05);
  assert.ok(Math.abs(body.lon - 75.7873) < 0.05);
});

test("POST /api/command-centre/route validates waypoints", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const bad = await fetch(`${base}/api/command-centre/route`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ waypoints: [[26.9, 75.8]] }),
  });
  assert.equal(bad.status, 400);
});

test("GET /api/command-centre/nearby validates coordinates", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const bad = await fetch(`${base}/api/command-centre/nearby?lat=999&lon=75`);
  assert.equal(bad.status, 400);
});
