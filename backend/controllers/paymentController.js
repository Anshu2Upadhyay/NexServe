const mongoose = require("mongoose");
const Job = require("../models/Job");
const Worker = require("../models/Worker");
const LedgerEntry = require("../models/LedgerEntry");
const { createNotification } = require("../services/notificationService");
const { emitJobStatus } = require("../realtime/socket");
const {
    billForJob,
    activePaymentEntry,
    createPaymentEntry,
    publicLedgerEntry,
} = require("../services/ledgerService");

const validId = (id) => mongoose.Types.ObjectId.isValid(id);
const notify = async (payload) => {
    try { await createNotification(payload); } catch (e) { console.error("Notification error:", e.message); }
};

// Customer says: "I have paid the worker directly by cash/UPI."
// This does NOT mark the job paid — the worker must confirm receipt.
const makePayment = async (req, res) => {
    try {
        const { jobId } = req.params;
        const paymentMethod = String(req.body?.paymentMethod || "").toLowerCase();
        if (!validId(jobId)) return res.status(400).json({ success: false, message: "Invalid job ID" });
        if (!["cash", "upi"].includes(paymentMethod)) {
            return res.status(400).json({ success: false, message: "Choose Cash or UPI to pay the worker directly." });
        }
        const job = await Job.findOne({ _id: jobId, customer: req.user.id });
        if (!job) return res.status(404).json({ success: false, message: "Job not found" });
        if (!["in_progress", "completed"].includes(job.status)) {
            return res.status(400).json({ success: false, message: "Payment opens after the work is done and the final bill is ready." });
        }
        if (!job.finalPrice || Number(job.finalPrice) <= 0) {
            return res.status(400).json({ success: false, message: "Final bill has not been set yet." });
        }
        if (job.paymentStatus === "paid") {
            return res.status(400).json({ success: false, message: "Payment is already confirmed." });
        }
        if (job.paymentStatus === "awaiting_worker_confirmation") {
            return res.status(400).json({ success: false, message: "Waiting for the worker to confirm receipt." });
        }
        const worker = await Worker.findById(job.assignedWorker).select("name upiId");
        if (!worker) return res.status(400).json({ success: false, message: "No worker is assigned to this job." });
        if (paymentMethod === "upi" && !worker.upiId) {
            return res.status(400).json({ success: false, message: "This worker has not added a UPI ID. Please pay by cash." });
        }

        let entry = await activePaymentEntry(job._id);
        if (entry && entry.status === "disputed") {
            // Customer pays again after a dispute: close the disputed record
            // with a reversal and open a fresh pending entry. Amounts of the
            // original entry are never edited.
            await LedgerEntry.create({
                job: job._id, customer: job.customer, worker: job.assignedWorker,
                type: "reversal", grossAmount: entry.grossAmount,
                commissionPercent: entry.commissionPercent,
                commissionAmount: entry.commissionAmount,
                workerAmount: entry.workerAmount,
                paymentMethod: entry.paymentMethod, status: "reversed",
                invoiceNumber: entry.invoiceNumber, reversalOf: entry._id,
                note: "Disputed payment superseded by a new payment attempt",
            });
            entry.status = "reversed";
            await entry.save();
            entry = null;
        }
        if (!entry) {
            entry = await createPaymentEntry({ job, paymentMethod });
        } else {
            entry.customerConfirmedAt = new Date();
            await entry.save();
        }

        job.paymentStatus = "awaiting_worker_confirmation";
        job.paymentMethod = paymentMethod;
        job.customerPaymentConfirmedAt = new Date();
        job.paymentDisputedAt = null;
        job.paymentDisputeReason = null;
        job.transactionId = String(entry._id);
        await job.save();

        await notify({
            recipient: job.assignedWorker, recipientRole: "worker", type: "payment",
            title: "Confirm payment receipt",
            message: `Customer says they paid ₹${job.finalPrice} by ${paymentMethod.toUpperCase()}. Please confirm you received it.`,
            job: job._id,
        });
        emitJobStatus(job, { paymentStatus: job.paymentStatus });
        return res.status(200).json({
            success: true,
            message: "Payment recorded. Waiting for the worker to confirm receipt.",
            bill: billForJob(job),
            payment: publicLedgerEntry(entry),
            jobId: job._id,
        });
    } catch (error) {
        console.error("Make payment error:", error);
        return res.status(500).json({ success: false, message: "Could not record the payment." });
    }
};

// Worker confirms the money actually arrived. Only now is the job paid.
const confirmPaymentReceipt = async (req, res) => {
    try {
        const { jobId } = req.params;
        if (!validId(jobId)) return res.status(400).json({ success: false, message: "Invalid job ID" });
        const job = await Job.findOne({ _id: jobId, assignedWorker: req.user.id });
        if (!job) return res.status(404).json({ success: false, message: "Job not found" });
        if (job.paymentStatus === "paid") {
            return res.status(400).json({ success: false, message: "Payment is already confirmed." });
        }
        if (job.paymentStatus !== "awaiting_worker_confirmation") {
            return res.status(400).json({ success: false, message: "The customer has not marked this job as paid yet." });
        }
        const entry = await activePaymentEntry(job._id);
        if (!entry) return res.status(400).json({ success: false, message: "No payment record found for this job." });
        entry.status = "paid";
        entry.workerConfirmedAt = new Date();
        entry.paidAt = new Date();
        await entry.save();

        job.paymentStatus = "paid";
        job.workerPaymentConfirmedAt = new Date();
        job.paidAt = new Date();
        job.paymentDisputedAt = null;
        job.paymentDisputeReason = null;
        await job.save();

        await notify({
            recipient: job.customer, recipientRole: "customer", type: "payment",
            title: "Payment confirmed",
            message: `The worker confirmed receipt of ₹${job.finalPrice}. Thank you.`,
            job: job._id,
        });
        emitJobStatus(job, { paymentStatus: job.paymentStatus });
        return res.status(200).json({
            success: true, message: "Payment receipt confirmed.",
            bill: billForJob(job), payment: publicLedgerEntry(entry), jobId: job._id,
        });
    } catch (error) {
        console.error("Confirm payment error:", error);
        return res.status(500).json({ success: false, message: "Could not confirm the payment." });
    }
};

// Worker says the money did not arrive. The job is NOT paid and the
// dispute becomes visible to admin in the finance view.
const disputePayment = async (req, res) => {
    try {
        const { jobId } = req.params;
        if (!validId(jobId)) return res.status(400).json({ success: false, message: "Invalid job ID" });
        const job = await Job.findOne({ _id: jobId, assignedWorker: req.user.id });
        if (!job) return res.status(404).json({ success: false, message: "Job not found" });
        if (job.paymentStatus !== "awaiting_worker_confirmation") {
            return res.status(400).json({ success: false, message: "There is no unconfirmed payment to dispute." });
        }
        const reason = String(req.body?.reason || "Worker says payment was not received").trim().slice(0, 500);
        const entry = await activePaymentEntry(job._id);
        if (entry) {
            entry.status = "disputed";
            entry.disputedAt = new Date();
            entry.disputeReason = reason;
            await entry.save();
        }
        job.paymentStatus = "disputed";
        job.paymentDisputedAt = new Date();
        job.paymentDisputeReason = reason;
        await job.save();
        await notify({
            recipient: job.customer, recipientRole: "customer", type: "payment",
            title: "Payment not received",
            message: "The worker says the payment was not received. Please pay again or contact support.",
            job: job._id,
        });
        emitJobStatus(job, { paymentStatus: job.paymentStatus });
        return res.status(200).json({ success: true, message: "Payment dispute recorded for admin review.", jobId: job._id });
    } catch (error) {
        console.error("Dispute payment error:", error);
        return res.status(500).json({ success: false, message: "Could not record the dispute." });
    }
};

// Receipt / invoice data for the customer, and earning slip for the worker.
const getInvoice = async (req, res) => {
    try {
        const { jobId } = req.params;
        if (!validId(jobId)) return res.status(400).json({ success: false, message: "Invalid job ID" });
        const job = await Job.findById(jobId)
            .populate("customer", "name phone")
            .populate("assignedWorker", "name phone upiId");
        if (!job) return res.status(404).json({ success: false, message: "Job not found" });
        const uid = String(req.user.id);
        const isCustomer = req.user.role === "customer" && String(job.customer?._id || job.customer) === uid;
        const isWorker = req.user.role === "worker" && String(job.assignedWorker?._id || job.assignedWorker) === uid;
        if (!isCustomer && !isWorker && req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "You cannot view this receipt." });
        }
        const entries = await LedgerEntry.find({ job: job._id }).sort({ createdAt: 1 });
        const bill = billForJob(job);
        return res.status(200).json({
            success: true,
            invoice: {
                invoiceNumber: bill.invoiceNumber,
                jobId: job._id,
                title: job.title,
                category: job.category,
                area: job.area,
                city: job.city,
                customerName: job.customer?.name || "Customer",
                workerName: job.assignedWorker?.name || "Worker",
                status: job.status,
                paymentStatus: job.paymentStatus,
                paymentMethod: job.paymentMethod,
                serviceCharge: bill.serviceCharge,
                visitingCharge: bill.visitingCharge,
                totalAmount: bill.totalAmount + bill.visitingCharge,
                commissionPercent: bill.commissionPercent,
                commissionAmount: bill.commissionAmount,
                workerAmount: bill.workerAmount,
                paidAt: job.paidAt,
                createdAt: job.createdAt,
                ledger: entries.map(publicLedgerEntry),
            },
        });
    } catch (error) {
        console.error("Invoice error:", error);
        return res.status(500).json({ success: false, message: "Could not load the receipt." });
    }
};

module.exports = { makePayment, confirmPaymentReceipt, disputePayment, getInvoice };
