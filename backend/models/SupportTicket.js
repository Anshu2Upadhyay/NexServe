const mongoose = require("mongoose");

const replySchema = new mongoose.Schema(
    {
        author: { type: mongoose.Schema.Types.ObjectId, required: true },
        authorRole: { type: String, enum: ["customer", "worker", "admin"], required: true },
        authorName: { type: String, default: "" },
        text: { type: String, required: true, trim: true, maxlength: 2000 },
    },
    { timestamps: true }
);

const supportTicketSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
        userRole: { type: String, enum: ["customer", "worker"], required: true },
        userName: { type: String, default: "" },
        job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", default: null },
        category: {
            type: String,
            enum: ["payment", "worker_behaviour", "quality", "other"],
            default: "other",
        },
        subject: { type: String, required: true, trim: true, maxlength: 160 },
        message: { type: String, required: true, trim: true, maxlength: 2000 },
        status: { type: String, enum: ["open", "in_progress", "resolved"], default: "open", index: true },
        replies: [replySchema],
        lastReplyAt: { type: Date, default: Date.now },
    },
    { timestamps: true }
);
supportTicketSchema.index({ status: 1, updatedAt: -1 });
supportTicketSchema.index({ user: 1, userRole: 1, createdAt: -1 });

module.exports = mongoose.model("SupportTicket", supportTicketSchema);
