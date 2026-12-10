const rateLimit = require("express-rate-limit");
const make = (windowMs, max, message) => rateLimit({
    windowMs, max, standardHeaders: true, legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, message }),
});
const authLimiter = make(15 * 60 * 1000, Number(process.env.AUTH_RATE_LIMIT || 30), "Too many login/register attempts. Please try again later.");
const passwordResetLimiter = make(60 * 60 * 1000, Number(process.env.PASSWORD_RESET_RATE_LIMIT || 5), "Too many password reset requests. Please try again later.");
const otpLimiter = make(15 * 60 * 1000, Number(process.env.OTP_RATE_LIMIT || 10), "Too many OTP attempts. Please try again later.");
const jobCreateLimiter = make(60 * 60 * 1000, Number(process.env.JOB_CREATE_RATE_LIMIT || 20), "Too many job requests. Please try again later.");
const uploadLimiter = make(60 * 60 * 1000, 30, "Too many uploads. Please try again later.");
module.exports = { authLimiter, passwordResetLimiter, otpLimiter, jobCreateLimiter, uploadLimiter };
