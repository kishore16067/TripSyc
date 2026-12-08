const bcrypt = require("bcryptjs");
const prisma = require("../config/prisma");
const env = require("../config/env");
const HttpError = require("../utils/http-error");
const { createSessionToken, hashSessionToken } = require("../utils/session-token");
const { getState, saveStateWithClient } = require("../services/state.service");

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("invalid-login-timing-placeholder", 12);

function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, city: user.city || "" };
}

function setSessionCookie(res, token) {
  res.cookie(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api",
    maxAge: SESSION_TTL_MS,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(env.SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api",
  });
}

async function register(req, res, next) {
  try {
    const body = req.validatedBody;
    const passwordHash = await hashPassword(body.password);
    const token = createSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { name: body.name, email: body.email, city: body.city, passwordHash },
        select: { id: true, name: true, email: true, city: true },
      });
      await tx.tripMember.updateMany({
        where: { email: created.email, userId: null },
        data: { userId: created.id, status: "active", joinedAt: new Date() },
      });
      await saveStateWithClient(tx, created, body.state || { trips: [], current: null });
      await tx.session.create({
        data: { userId: created.id, tokenHash: hashSessionToken(token), expiresAt },
      });
      return created;
    });
    const state = await getState(user);
    setSessionCookie(res, token);
    res.status(201).json({ user: publicUser(user), state });
  } catch (error) {
    if (error.code === "P2002" && error.meta && error.meta.target && error.meta.target.includes("email")) {
      return next(new HttpError(409, "An account with that email already exists."));
    }
    next(error);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.validatedBody;
    const user = await prisma.user.findUnique({ where: { email } });
    const valid = await verifyPassword(password, user ? user.passwordHash : DUMMY_PASSWORD_HASH);
    if (!user || !valid) {
      throw new HttpError(401, "Incorrect email or password. Please try again.");
    }

    const token = createSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await prisma.$transaction([
      prisma.session.deleteMany({
        where: { userId: user.id, expiresAt: { lte: new Date() } },
      }),
      prisma.tripMember.updateMany({
        where: { email: user.email, userId: null },
        data: { userId: user.id, status: "active", joinedAt: new Date() },
      }),
      prisma.session.create({
        data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt },
      }),
    ]);
    setSessionCookie(res, token);
    const state = await getState(publicUser(user));
    res.json({ user: publicUser(user), state });
  } catch (error) {
    next(error);
  }
}

async function me(req, res) {
  res.json({ user: publicUser(req.user) });
}

async function logout(req, res, next) {
  clearSessionCookie(res);
  try {
    await prisma.session.delete({ where: { id: req.sessionId } });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  login,
  me,
  logout,
  publicUser,
  setSessionCookie,
  clearSessionCookie,
  hashPassword,
  verifyPassword,
};
