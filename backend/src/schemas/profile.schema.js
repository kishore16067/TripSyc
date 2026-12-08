const { z } = require("zod");

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  city: z.string().trim().max(80).default(""),
});

module.exports = { profileSchema };
