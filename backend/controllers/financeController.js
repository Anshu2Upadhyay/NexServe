const mongoose = require("mongoose");
const Job = require("../models/Job");
const LedgerEntry = require("../models/LedgerEntry");
const { publicLedgerEntry } = require("../services/ledgerService");
const { paymentConfig } = require("../config/payment");
const { parsePagination, paginationMeta } = require("../utils/pagination");

const validId = (id) => mongoose.Types.ObjectId.isValid(id);

// Admin finance: revenue, commission earned, pending settlements,
// disputes and the full per-job ledger. Settlement here means the worker
// has settled the platform commission with NexServe (the customer already
// paid the worker directly by cash/UPI).
const getFinance = async (req, res) => {
    try {
        const pagination = parsePagination(req, 20, 100);
        const status = String(req.query.status || "").toLowerCase();
        const filter = status ? { status } : {};
        const [entries, total, sums, disputes] = await Promise.all([
            LedgerEntry.find(filter)
                .populate("job", "title category")
                .populate("customer", "name")
                .populate("worker", "name")
                .sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit),
            LedgerEntry.countDocuments(filter),
            LedgerEntry.aggregate([
                { $match: { type: { $in: ["job_payment", "visiting_charge"] } } },
                { $group: {
                    _id: "$status",
                    gross: { $sum: "$grossAmount" },
                    commission: { $sum: "$commissionAmount" },
                    workerAmount: { $sum: "$workerAmount" },
                    count: { $sum: 1 },
                } },
            ]),
            LedgerEntry.find({ status: "disputed" })
                .populate("job", "title category")
                .populate("customer", "name phone")
                .populate("worker", "name phone")
                .sort({ disputedAt: -1 }).limit(50),
        ]);
        const byStatus = Object.fromEntries(sums.map((row) => [row._id, row]));
        const paid = byStatus.paid || { gross: 0, commission: 0, workerAmount: 0, count: 0 };
        const settled = byStatus.settled || { gross: 0, commission: 0, workerAmount: 0, count: 0 };
        return res.status(200).json({
            success: true,
            config: paymentConfig(),
            summary: {
                totalRevenue: (paid.gross || 0) + (settled.gross || 0),
                commissionEarned: (paid.commission || 0) + (settled.commission || 0),
                commissionSettled: settled.commission || 0,
                pendingSettlement: paid.commission || 0,
                pendingSettlementJobs: paid.count || 0,
                workerEarningsPaid: (paid.workerAmount || 0) + (settled.workerAmount || 0),
                disputedCount: byStatus.disputed?.count || 0,
                awaitingConfirmation: byStatus.pending?.count || 0,
            },
            disputes: disputes.map(publicLedgerEntry),
            ledger: entries.map(publicLedgerEntry),
            pagination: paginationMeta(pagination, total),
        });
    } catch (error) {
        console.error("Admin finance error:", error);
        return res.status(500).json({ success: false, message: "Unable to load finance data" });
    }
};

const settleLedgerEntry = async (req, res) => {
    try {
        if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid ledger entry ID" });
        const entry = await LedgerEntry.findById(req.params.id);
        if (!entry) return res.status(404).json({ success: false, message: "Ledger entry not found" });
        if (entry.status !== "paid") {
            return res.status(400).json({ success: false, message: "Only a paid entry can be marked settled." });
        }
        entry.status = "settled";
        entry.settledAt = new Date();
        entry.settledBy = req.user.id;
        await entry.save();
        await LedgerEntry.create({
            job: entry.job, customer: entry.customer, worker: entry.worker,
            type: "settlement", grossAmount: entry.commissionAmount,
            commissionPercent: entry.commissionPercent,
            commissionAmount: entry.commissionAmount, workerAmount: 0,
            paymentMethod: entry.paymentMethod, status: "settled",
            invoiceNumber: entry.invoiceNumber, reversalOf: entry._id,
            settledAt: new Date(), settledBy: req.user.id,
            note: "Platform commission settled manually by admin",
        });
        return res.status(200).json({ success: true, message: "Settlement recorded.", entry: publicLedgerEntry(entry) });
    } catch (error) {
        console.error("Settle ledger error:", error);
        return res.status(500).json({ success: false, message: "Unable to record settlement" });
    }
};

// Manual refund record for cash/UPI-direct: money moves outside the app,
// admin records it here as a reversal + refund entry. Original amounts
// are never edited.
const refundLedgerEntry = async (req, res) => {
    try {
        if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid ledger entry ID" });
        const entry = await LedgerEntry.findById(req.params.id);
        if (!entry) return res.status(404).json({ success: false, message: "Ledger entry not found" });
        if (!["paid", "settled", "disputed"].includes(entry.status)) {
            return res.status(400).json({ success: false, message: "Only a paid or disputed entry can be refunded." });
        }
        const refund = await LedgerEntry.create({
            job: entry.job, customer: entry.customer, worker: entry.worker,
            type: "refund", grossAmount: entry.grossAmount,
            commissionPercent: entry.commissionPercent,
            commissionAmount: entry.commissionAmount,
            workerAmount: entry.workerAmount,
            paymentMethod: entry.paymentMethod, status: "refunded",
            invoiceNumber: entry.invoiceNumber, reversalOf: entry._id,
            note: String(req.body?.note || "Manual cash/UPI refund recorded by admin").slice(0, 500),
        });
        entry.status = "refunded";
        await entry.save();
        await Job.findByIdAndUpdate(entry.job, { $set: { paymentStatus: "refunded" } });
        return res.status(200).json({ success: true, message: "Refund recorded.", entry: publicLedgerEntry(refund) });
    } catch (error) {
        console.error("Refund ledger error:", error);
        return res.status(500).json({ success: false, message: "Unable to record refund" });
    }
};

// Admin resolves a payment dispute: either the worker did receive the
// money (mark paid) or the customer must pay again (reopen as pending).
const resolveDispute = async (req, res) => {
    try {
        if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid ledger entry ID" });
        const decision = String(req.body?.decision || "").toLowerCase();
        if (!["paid", "reopen"].includes(decision)) {
            return res.status(400).json({ success: false, message: "Decision must be paid or reopen." });
        }
        const entry = await LedgerEntry.findById(req.params.id);
        if (!entry) return res.status(404).json({ success: false, message: "Ledger entry not found" });
        if (entry.status !== "disputed") {
            return res.status(400).json({ success: false, message: "This entry is not disputed." });
        }
        if (decision === "paid") {
            entry.status = "paid";
            entry.workerConfirmedAt = new Date();
            entry.paidAt = new Date();
            await entry.save();
            await Job.findByIdAndUpdate(entry.job, {
                $set: { paymentStatus: "paid", paidAt: new Date(), workerPaymentConfirmedAt: new Date(), paymentDisputedAt: null, paymentDisputeReason: null },
            });
        } else {
            entry.status = "pending";
            entry.disputedAt = null;
            entry.disputeReason = null;
            entry.customerConfirmedAt = null;
            await entry.save();
            await Job.findByIdAndUpdate(entry.job, {
                $set: { paymentStatus: "pending", customerPaymentConfirmedAt: null, paymentDisputedAt: null, paymentDisputeReason: null },
            });
        }
        return res.status(200).json({ success: true, message: "Dispute resolved.", entry: publicLedgerEntry(entry) });
    } catch (error) {
        console.error("Resolve dispute error:", error);
        return res.status(500).json({ success: false, message: "Unable to resolve dispute" });
    }
};

module.exports = { getFinance, settleLedgerEntry, refundLedgerEntry, resolveDispute };
