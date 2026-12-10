const mongoose = require("mongoose");

// Append-only money record. There is intentionally no edit/delete API:
// corrections are new reversal/refund entries that reference the original.
const ledgerEntrySchema = new mongoose.Schema(
    {
        job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true, index: true },
        customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        worker: { type: mongoose.Schema.Types.ObjectId, ref: "Worker", default: null, index: true },
        type: {
            type: String,
            enum: ["job_payment", "visiting_charge", "refund", "reversal", "settlement"],
            default: "job_payment",
            index: true,
        },
        // All amounts are positive; type/status describe the direction.
        grossAmount: { type: Number, required: true, min: 0 },
        commissionPercent: { type: Number, default: 0, min: 0, max: 100 },
        commissionAmount: { type: Number, default: 0, min: 0 },
        workerAmount: { type: Number, default: 0, min: 0 },
        paymentMethod: { type: String, enum: ["cash", "upi"], required: true },
        status: {
            type: String,
            enum: ["pending", "paid", "settled", "disputed", "refunded", "reversed"],
            default: "pending",
            index: true,
        },
        invoiceNumber: { type: String, default: null, trim: true, index: true },
        customerConfirmedAt: { type: Date, default: null },
        workerConfirmedAt: { type: Date, default: null },
        paidAt: { type: Date, default: null },
        disputedAt: { type: Date, default: null },
        disputeReason: { type: String, default: null, trim: true },
        settledAt: { type: Date, default: null },
        settledBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
        reversalOf: { type: mongoose.Schema.Types.ObjectId, ref: "LedgerEntry", default: null },
        note: { type: String, default: "", trim: true },
    },
    { timestamps: true }
);

ledgerEntrySchema.index({ worker: 1, status: 1, createdAt: -1 });
ledgerEntrySchema.index({ status: 1, createdAt: -1 });
ledgerEntrySchema.index({ job: 1, type: 1, createdAt: -1 });

// Money fields cannot be rewritten after creation. Status/confirmation
// fields may move forward through the payment service only.
const IMMUTABLE_FIELDS = ["job", "customer", "worker", "type", "grossAmount", "commissionPercent", "commissionAmount", "workerAmount", "paymentMethod", "invoiceNumber", "reversalOf"];
ledgerEntrySchema.pre("save", function () {
    if (!this.isNew) {
        const changed = IMMUTABLE_FIELDS.filter((field) => this.isModified(field));
        if (changed.length) {
            throw new Error(`Ledger entries are immutable: ${changed.join(", ")}`);
        }
    }
});
ledgerEntrySchema.pre(["deleteOne", "deleteMany", "findOneAndDelete"], function () {
    throw new Error("Ledger entries cannot be deleted; create a reversal entry");
});

module.exports = mongoose.model("LedgerEntry", ledgerEntrySchema);
