const express = require("express");

const {
    getDashboard,
    getUsers,
    toggleUserBlock,
    getJobs,
    getMapPins,
    getCategories,
    createCategory,
    updateCategory,
    getWorkerVerifications,
    updateWorkerVerification,
    getReports,
} = require("../controllers/adminController");

const { protect, authorize } = require("../middleware/authMiddleware");

const { getAdminWorkerDocument } = require("../controllers/workerDocumentController");
const { updateServiceArea } = require("../controllers/serviceAreaController");
const { getFinance, settleLedgerEntry, refundLedgerEntry, resolveDispute } = require("../controllers/financeController");
const { getAdminTickets, updateAdminTicket } = require("../controllers/supportController");
const { getJobMessages } = require("../controllers/chatController");
const Job = require("../models/Job");
const router = express.Router();

router.get("/categories", getCategories);

router.use(protect, authorize("admin"));

router.get("/dashboard", getDashboard);
router.get("/users", getUsers);
router.patch("/users/:id/block", toggleUserBlock);
router.get("/jobs", getJobs);
router.get("/map-pins", getMapPins);
router.post("/categories", createCategory);
router.patch("/categories/:id", updateCategory);
router.get("/worker-verifications", getWorkerVerifications);
router.patch("/worker-verifications/:id", updateWorkerVerification);
router.get("/reports", getReports);
router.get("/worker-verifications/:id/documents/:type", getAdminWorkerDocument);
router.patch("/service-area", updateServiceArea);
router.get("/finance", getFinance);
router.patch("/finance/ledger/:id/settle", settleLedgerEntry);
router.patch("/finance/ledger/:id/refund", refundLedgerEntry);
router.patch("/finance/ledger/:id/resolve-dispute", resolveDispute);

router.get("/support", getAdminTickets);
router.patch("/support/:id", updateAdminTicket);
router.get("/jobs/:jobId/messages", getJobMessages);
router.get("/ai/dataset.csv", async (req, res) => {
    const jobs = await Job.find({}).select("description category requiredSkill difficulty").sort({ createdAt: -1 }).limit(5000).lean();
    const esc = (v) => `"${String(v || "").replaceAll('"', '""')}"`;
    const rows = ["description,category,requiredSkill,difficulty",
        ...jobs.map((j) => [j.description, j.category, j.requiredSkill, j.difficulty].map(esc).join(","))];
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=nexserve-ai-dataset.csv");
    return res.status(200).send(rows.join("\n"));
});

module.exports = router;
