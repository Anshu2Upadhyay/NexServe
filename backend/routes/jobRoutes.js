const express = require("express");

const {
    createJob,
    predictCategory,
    getMyJobs,
    getMyWorkerJobs,
    getJobDetails,
    getAvailableJobs,
    acceptJob,
    rejectJob,
    startTravel,
    arriveJob,
    verifyJobOTP,
    setFinalPrice,
    completeJob,
    rateWorker,
    cancelJob,
    deleteJob
} = require("../controllers/jobController");

const {
    getWorkerJobDetails
} = require("../controllers/workerJobController");
const { makePayment, confirmPaymentReceipt, disputePayment, getInvoice } = require("../controllers/paymentController");
const { getJobMessages, postJobMessage, markJobMessagesRead } = require("../controllers/chatController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

const router = express.Router();
const { jobCreateLimiter, otpLimiter } = require("../middleware/rateLimit");


// ======================================================
// CUSTOMER ROUTES
// ======================================================

// Create a new job
router.post(
    "/",
    jobCreateLimiter,
    protect,
    authorize("customer"),
    createJob
);


router.post("/predict-category", protect, authorize("customer"), predictCategory);

// In-app chat (customer + assigned worker; admin read-only)
router.get("/:jobId/messages", protect, getJobMessages);
router.post("/:jobId/messages", protect, authorize("customer", "worker"), postJobMessage);
router.patch("/:jobId/messages/read", protect, authorize("customer", "worker"), markJobMessagesRead);

// Get logged-in customer's jobs
router.get(
    "/my-jobs",
    protect,
    authorize("customer"),
    getMyJobs
);


// ======================================================
// WORKER ROUTES
// ======================================================

// Get available jobs for worker
router.get(
    "/available",
    protect,
    authorize("worker"),
    getAvailableJobs
);


// Get logged-in worker's assigned jobs
router.get(
    "/worker/my-jobs",
    protect,
    authorize("worker"),
    getMyWorkerJobs
);


// Get worker-specific job details
// IMPORTANT:
// Keep this before /:jobId
router.get(
    "/worker/:jobId",
    protect,
    authorize("worker"),
    getWorkerJobDetails
);


// ======================================================
// CUSTOMER SINGLE JOB DETAILS
// ======================================================

router.get(
    "/:jobId",
    protect,
    authorize("customer"),
    getJobDetails
);


// ======================================================
// WORKER JOB ACTIONS
// ======================================================

// Accept job
router.patch(
    "/:jobId/accept",
    protect,
    authorize("worker"),
    acceptJob
);

router.patch(
    "/:jobId/reject",
    protect,
    authorize("worker"),
    rejectJob
);


// Worker starts travelling to customer
router.patch(
    "/:jobId/on-the-way",
    protect,
    authorize("worker"),
    startTravel
);

router.patch(
    "/:jobId/arrived",
    protect,
    authorize("worker"),
    arriveJob
);


// Verify customer's OTP
router.patch(
    "/:jobId/verify-otp",
    otpLimiter,
    protect,
    authorize("worker"),
    verifyJobOTP
);


// Set final price after inspecting the work
router.patch(
    "/:jobId/final-price",
    protect,
    authorize("worker"),
    setFinalPrice
);


// Complete job
router.patch(
    "/:jobId/complete",
    protect,
    authorize("worker"),
    completeJob
);


// ======================================================
// PAYMENT (cash / UPI-direct, worker confirms receipt)
// ======================================================

router.patch("/:jobId/payment", protect, authorize("customer"), makePayment);
router.patch("/:jobId/payment/confirm", protect, authorize("worker"), confirmPaymentReceipt);
router.patch("/:jobId/payment/dispute", protect, authorize("worker"), disputePayment);
router.get("/:jobId/invoice", protect, getInvoice);


// ======================================================
// CUSTOMER RATING
// ======================================================

router.patch(
    "/:jobId/rate",
    protect,
    authorize("customer"),
    rateWorker
);


// ======================================================
// JOB CANCELLATION
// ======================================================

// Customer cancels job
router.patch(
    "/:jobId/cancel",
    protect,
    authorize("customer"),
    cancelJob
);

router.delete(
    "/:jobId",
    protect,
    authorize("customer"),
    deleteJob
);


// Worker cancels job
router.patch(
    "/:jobId/worker-cancel",
    protect,
    authorize("worker"),
    cancelJob
);


// ======================================================
// EXPORT ROUTER
// ======================================================

module.exports = router;