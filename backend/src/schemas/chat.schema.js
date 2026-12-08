const { z } = require("zod");

const conversationSchema = z.object({
  title: z.string().trim().min(1).max(120).default("Travel planning"),
  tripId: z.string().max(128).nullable().optional(),
});
const messagesSchema = z.object({
  userMessage: z.string().trim().min(1).max(6000),
  assistantMessage: z.string().trim().min(1).max(12000),
});
const assistantRequestSchema = z.object({
  userMessage: z.string().trim().min(1).max(6000),
  tripId: z.string().max(128).optional(),
});

module.exports = { conversationSchema, messagesSchema, assistantRequestSchema };
