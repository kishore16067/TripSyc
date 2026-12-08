const { z } = require("zod");
const { stateSchema } = require("./state.schema");

const email = z.string().trim().toLowerCase().pipe(
  z.email("Please enter a valid email address.").max(254),
);
const registerPassword = z.string().min(8).max(128).refine(
  (value) => Buffer.byteLength(value, "utf8") <= 72,
  "Password must not exceed 72 UTF-8 bytes.",
);
const loginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required.").max(128),
});
const registerSchema = z.object({
  email,
  password: registerPassword,
  name: z.string().trim().min(2).max(80),
  city: z.string().trim().max(80).optional().default(""),
  state: stateSchema.optional(),
});

module.exports = { loginSchema, registerSchema };
