const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { getPushConfig, saveSubscription, deleteSubscription } = require("../controllers/pushController");

const router = express.Router();
router.get("/config", getPushConfig);
router.post("/subscriptions", protect, saveSubscription);
router.delete("/subscriptions", protect, deleteSubscription);
module.exports = router;
