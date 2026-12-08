const { z } = require("zod");
const { tripSchema } = require("./state.schema");

const joinSchema = z.object({ code: z.string().trim().min(4).max(40) });
const invitationSchema = z.object({
  name: z.string().trim().min(1).max(500),
  email: z.string().trim().email().max(254),
  role: z.enum(["member", "organiser", "organizer"]).default("member"),
});

module.exports = { tripSchema, joinSchema, invitationSchema };
