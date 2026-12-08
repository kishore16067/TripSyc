const prisma = require("../config/prisma");
const env = require("../config/env");
const { hashSessionToken } = require("../utils/session-token");

async function requireAuth(req, res, next) {
  const authorization = req.get("authorization") || "";
  const bearer = /^Bearer ([A-Za-z0-9_-]{40,64})$/.exec(authorization);
  const token = req.cookies[env.SESSION_COOKIE_NAME] || (bearer && bearer[1]);
  if (!token) return res.status(401).json({ error: "Authentication required." });

  try {
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: { user: { select: { id: true, name: true, email: true, city: true } } },
    });
    if (!session || session.expiresAt <= new Date()) {
      if (session) await prisma.session.delete({ where: { id: session.id } });
      return res.status(401).json({ error: "Session expired. Please log in again." });
    }
    req.user = session.user;
    req.sessionId = session.id;
    req.sessionToken = token;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = requireAuth;
