const prisma = require("../config/prisma");
const { listHiddenGemsQuerySchema, createHiddenGemSchema } = require("../schemas/hidden-gem.schema");

async function listHiddenGems(req, res, next) {
  try {
    const parsed = listHiddenGemsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid query parameters." });
    }
    const { q, state, category, budget } = parsed.data;
    const where = { status: "approved" };
    if (state) where.state = state;
    if (budget === "low") where.budgetPerDay = { lt: 2000 };
    if (budget === "mid") where.budgetPerDay = { gte: 2000, lte: 5000 };
    if (budget === "high") where.budgetPerDay = { gt: 5000 };

    const rows = await prisma.hiddenGem.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        state: true,
        country: true,
        description: true,
        budgetPerDay: true,
        tags: true,
        latitude: true,
        longitude: true,
        imagePath: true,
        status: true,
        createdAt: true,
      },
    });

    const filtered = rows.filter((gem) => {
      if (category) {
        const tags = Array.isArray(gem.tags) ? gem.tags : [];
        if (!tags.includes(category)) return false;
      }
      if (q) {
        const needle = q.toLowerCase();
        const hay = `${gem.name} ${gem.state} ${gem.country} ${gem.description}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    res.json({ gems: filtered });
  } catch (error) {
    next(error);
  }
}

async function getHiddenGemById(req, res, next) {
  try {
    const gem = await prisma.hiddenGem.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
        state: true,
        country: true,
        description: true,
        budgetPerDay: true,
        tags: true,
        latitude: true,
        longitude: true,
        imagePath: true,
        status: true,
        createdAt: true,
      },
    });
    if (!gem || gem.status !== "approved") {
      return res.status(404).json({ error: "Hidden gem not found." });
    }
    res.json({ gem });
  } catch (error) {
    next(error);
  }
}

async function createHiddenGem(req, res, next) {
  try {
    const parsed = createHiddenGemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid hidden gem payload." });
    }
    const data = parsed.data;
    const gem = await prisma.hiddenGem.create({
      data: {
        submittedById: req.user.id,
        name: data.name,
        state: data.state,
        country: data.country,
        description: data.description,
        budgetPerDay: data.budgetPerDay ?? null,
        tags: data.tags,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        imagePath: "/assets/travel-landscape.svg",
        imageMimeType: "image/svg+xml",
        imageName: "travel-landscape.svg",
        status: "pending",
      },
    });
    res.status(201).json({ gem });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listHiddenGems,
  getHiddenGemById,
  createHiddenGem,
};
