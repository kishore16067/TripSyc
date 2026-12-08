const prisma = require("../config/prisma");
const { publicUser } = require("./auth.controller");

async function getProfile(req, res) {
  res.json({ user: req.user });
}

async function updateProfile(req, res) {
  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: req.validatedBody,
    select: { id: true, name: true, email: true, city: true },
  });
  res.json({ user: publicUser(user) });
}

module.exports = { getProfile, updateProfile };
