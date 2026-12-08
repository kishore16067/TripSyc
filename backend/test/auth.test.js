const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, test } = require("node:test");

const prisma = require("../src/config/prisma");
const { loginSchema, registerSchema } = require("../src/schemas/auth.schema");
const authController = require("../src/controllers/auth.controller");
const requireAuth = require("../src/middleware/auth");
const errorHandler = require("../src/middleware/error-handler");
const { hashSessionToken } = require("../src/utils/session-token");

const createdUserIds = [];

function mockRes() {
  return {
    statusCode: 200,
    payload: null,
    cookiesSet: [],
    cookiesCleared: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    cookie(name, val, opts) {
      this.cookiesSet.push({ name, val, opts });
    },
    clearCookie(name, opts) {
      this.cookiesCleared.push({ name, opts });
    },
    json(body) {
      this.payload = body;
      return this;
    },
  };
}

after(async () => {
  if (createdUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
});

test("loginSchema validates email format and non-empty password while preserving registerSchema rules", () => {
  const badEmail = loginSchema.safeParse({ email: "not-an-email", password: "secret" });
  assert.equal(badEmail.success, false);
  assert.equal(badEmail.error.issues[0].message, "Please enter a valid email address.");

  const emptyPass = loginSchema.safeParse({ email: "user@example.com", password: "" });
  assert.equal(emptyPass.success, false);
  assert.equal(emptyPass.error.issues[0].message, "Password is required.");

  // Any non-empty password passes schema so backend returns 401 for wrong credentials
  assert.equal(loginSchema.safeParse({ email: " USER@example.com ", password: "abc" }).success, true);

  // Registration still requires >= 8 characters
  assert.equal(
    registerSchema.safeParse({ name: "Test User", email: "user@example.com", password: "short" }).success,
    false
  );
});

test("register, successful login, failed 401 login attempts, requireAuth, and logout", async () => {
  const unique = crypto.randomUUID().slice(0, 8);
  const email = `authtest-${unique}@example.test`;
  const password = "CorrectPassword123!";

  // 1. Register
  const regRes = mockRes();
  let regErr = null;
  await authController.register(
    {
      validatedBody: {
        name: "Auth Tester",
        email,
        password,
        city: "Chennai",
        state: { trips: [], current: null },
      },
    },
    regRes,
    (err) => { regErr = err; }
  );
  assert.equal(regErr, null);
  assert.equal(regRes.statusCode, 201);
  assert.equal(regRes.payload.user.email, email);
  assert.equal(regRes.cookiesSet.length, 1);
  createdUserIds.push(regRes.payload.user.id);

  // Confirm bcrypt password hashing preserved
  const dbUser = await prisma.user.findUnique({ where: { id: regRes.payload.user.id } });
  assert.match(dbUser.passwordHash, /^\$2[ab]\$12\$/);

  // 2. Unsuccessful login: wrong password -> 401, no new session, preserves any existing cookie
  const sessionsBefore = await prisma.session.count({ where: { userId: dbUser.id } });
  const badPassRes = mockRes();
  let badPassErr = null;
  await authController.login(
    { validatedBody: { email, password: "WrongPassword999" } },
    badPassRes,
    (err) => { badPassErr = err; }
  );
  assert.ok(badPassErr);
  assert.equal(badPassErr.status, 401);
  assert.equal(badPassErr.message, "Incorrect email or password. Please try again.");
  const errorRes = mockRes();
  errorHandler(badPassErr, {}, errorRes, (err) => { throw err; });
  assert.equal(errorRes.statusCode, 401);
  assert.deepEqual(errorRes.payload, { error: "Incorrect email or password. Please try again." });
  assert.equal(badPassRes.cookiesSet.length, 0);
  assert.equal(badPassRes.cookiesCleared.length, 0);
  assert.equal(await prisma.session.count({ where: { userId: dbUser.id } }), sessionsBefore);

  // 3. Unsuccessful login: unknown email -> 401
  const badEmailRes = mockRes();
  let badEmailErr = null;
  await authController.login(
    { validatedBody: { email: `missing-${unique}@example.test`, password } },
    badEmailRes,
    (err) => { badEmailErr = err; }
  );
  assert.ok(badEmailErr);
  assert.equal(badEmailErr.status, 401);
  assert.equal(badEmailErr.message, "Incorrect email or password. Please try again.");
  assert.equal(badEmailRes.cookiesSet.length, 0);

  // 4. Successful login -> 200, sets cookie, stores hashed session token
  const okRes = mockRes();
  let okErr = null;
  await authController.login(
    { validatedBody: { email, password } },
    okRes,
    (err) => { okErr = err; }
  );
  assert.equal(okErr, null);
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.payload.user.email, email);
  assert.equal(okRes.cookiesSet.length, 1);

  const sessionToken = okRes.cookiesSet[0].val;
  const sessionRow = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(sessionToken) },
  });
  assert.ok(sessionRow);

  // 5. requireAuth accepts valid cookie
  const authReq = {
    get: () => "",
    cookies: { [okRes.cookiesSet[0].name]: sessionToken },
  };
  let passedNext = false;
  await requireAuth(authReq, mockRes(), (err) => {
    assert.equal(err, undefined);
    passedNext = true;
  });
  assert.equal(passedNext, true);
  assert.equal(authReq.user.id, dbUser.id);

  // 6. Logout deletes session and clears cookie
  const outRes = mockRes();
  await authController.logout({ sessionId: sessionRow.id }, outRes, (err) => {
    assert.ifError(err);
  });
  assert.equal(outRes.payload.success, true);
  assert.equal(outRes.cookiesCleared.length, 1);
  assert.equal(await prisma.session.findUnique({ where: { id: sessionRow.id } }), null);
});
