const express = require("express");
const { protect, authorize } = require("../middleware/authMiddleware");
const { createTicket, getMyTickets, getTicket, replyToTicket } = require("../controllers/supportController");

const router = express.Router();
router.post("/", protect, authorize("customer", "worker"), createTicket);
router.get("/mine", protect, authorize("customer", "worker"), getMyTickets);
router.get("/:id", protect, getTicket);
router.post("/:id/replies", protect, replyToTicket);
module.exports = router;
