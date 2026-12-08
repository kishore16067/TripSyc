const express = require("express");
const requireAuth = require("../middleware/auth");
const chatRateLimit = require("../middleware/chat-rate-limit");
const validateBody = require("../middleware/validate");
const { conversationSchema, messagesSchema, assistantRequestSchema } = require("../schemas/chat.schema");
const controller = require("../controllers/chat.controller");

const router = express.Router();
router.use(requireAuth);
router.get("/capabilities", controller.capabilities);
router.post("/assistant", chatRateLimit, validateBody(assistantRequestSchema), controller.getAssistantReply);
router.get("/conversations", controller.listConversations);
router.post("/conversations", validateBody(conversationSchema), controller.createConversation);
router.get("/conversations/:conversationId/messages", controller.getMessages);
router.post("/conversations/:conversationId/messages", validateBody(messagesSchema), controller.addMessages);
router.delete("/conversations/:conversationId", controller.deleteConversation);

module.exports = router;
