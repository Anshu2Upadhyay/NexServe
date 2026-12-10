const LedgerEntry = require("../models/LedgerEntry");
const { calculateBill, paymentConfig, roundMoney } = require("../config/payment");

const invoiceForJob = (job) => job.invoiceNumber || `NS-${String(job._id).slice(-8).toUpperCase()}`;

const billForJob = (job) => {
    const bill = calculateBill(job.finalPrice || 0);
    // Once a bill is issued, keep the commission snapshot stored on the job
    // even if the owner later changes the configured percentage.
    if (Number(job.finalPrice) > 0 && job.commissionPercent != null) {
        bill.commissionPercent = job.commissionPercent;
        bill.commissionAmount = roundMoney(job.commissionAmount ?? bill.commissionAmount);
        bill.workerAmount = roundMoney(job.workerEarningAmount ?? bill.workerAmount);
    }
    return { ...bill, invoiceNumber: invoiceForJob(job), visitingCharge: roundMoney(job.visitingCharge || 0) };
};

const applyBillSnapshot = (job) => {
    const bill = calculateBill(job.finalPrice || 0);
    job.commissionPercent = bill.commissionPercent;
    job.commissionAmount = bill.commissionAmount;
    job.workerEarningAmount = bill.workerAmount;
    job.platformFee = bill.commissionAmount;
    job.invoiceNumber = invoiceForJob(job);
    return billForJob(job);
};

const activePaymentEntry = (jobId) =>
    LedgerEntry.findOne({
        job: jobId,
        type: { $in: ["job_payment", "visiting_charge"] },
        status: { $in: ["pending", "paid", "settled", "disputed"] },
    }).sort({ createdAt: -1 });

const createPaymentEntry = async ({ job, paymentMethod, type = "job_payment", amount }) => {
    const bill = type === "visiting_charge"
        ? { grossAmount: roundMoney(amount), commissionPercent: 0, commissionAmount: 0, workerAmount: roundMoney(amount) }
        : billForJob(job);
    return LedgerEntry.create({
        job: job._id,
        customer: job.customer?._id || job.customer,
        worker: job.assignedWorker?._id || job.assignedWorker || null,
        type,
        grossAmount: bill.grossAmount,
        commissionPercent: bill.commissionPercent,
        commissionAmount: bill.commissionAmount,
        workerAmount: bill.workerAmount,
        paymentMethod,
        status: "pending",
        invoiceNumber: invoiceForJob(job),
        customerConfirmedAt: new Date(),
    });
};

const publicLedgerEntry = (entry) => {
    if (!entry) return null;
    const obj = typeof entry.toObject === "function" ? entry.toObject() : entry;
    return {
        id: obj._id,
        job: obj.job?._id || obj.job,
        jobTitle: obj.job?.title || null,
        customer: obj.customer?.name || obj.customer,
        worker: obj.worker?.name || obj.worker,
        workerId: obj.worker?._id || obj.worker,
        type: obj.type,
        grossAmount: obj.grossAmount,
        commissionPercent: obj.commissionPercent,
        commissionAmount: obj.commissionAmount,
        workerAmount: obj.workerAmount,
        paymentMethod: obj.paymentMethod,
        status: obj.status,
        invoiceNumber: obj.invoiceNumber,
        customerConfirmedAt: obj.customerConfirmedAt,
        workerConfirmedAt: obj.workerConfirmedAt,
        paidAt: obj.paidAt,
        disputedAt: obj.disputedAt,
        disputeReason: obj.disputeReason,
        settledAt: obj.settledAt,
        reversalOf: obj.reversalOf,
        note: obj.note,
        createdAt: obj.createdAt,
        updatedAt: obj.updatedAt,
    };
};

module.exports = {
    paymentConfig,
    calculateBill,
    billForJob,
    applyBillSnapshot,
    activePaymentEntry,
    createPaymentEntry,
    publicLedgerEntry,
    invoiceForJob,
};
