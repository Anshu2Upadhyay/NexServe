const express = require("express");

const {
    registerCustomer,
    registerWorker,
    loginCustomer,
    loginWorker,
    loginAdmin,
    forgotPassword,
    resetPassword
} = require("../controllers/authController");

const router = express.Router();
const { authLimiter, passwordResetLimiter } = require("../middleware/rateLimit");
router.use(authLimiter);

router.post("/customer/register", registerCustomer);
router.post("/worker/register", registerWorker);

router.post("/customer/login", loginCustomer);
router.post("/worker/login", loginWorker);
router.post("/admin/login", loginAdmin);

module.exports = router;
router.post("/forgot-password", passwordResetLimiter, forgotPassword);
router.post("/reset-password", passwordResetLimiter, resetPassword);
