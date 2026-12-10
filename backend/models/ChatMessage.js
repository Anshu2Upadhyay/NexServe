const mongoose = require("mongoose");

const chatMessageSchema = new mongoose.Schema(
    {
        job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true, index: true },
        sender: { type: mongoose.Schema.Types.ObjectId, required: true },
        senderRole: { type: String, enum: ["customer", "worker"], required: true },
        text: { type: String, required: true, trim: true, maxlength: 1000 },
        readBy: [{ type: mongoose.Schema.Types.ObjectId }],
    },
    { timestamps: true }
);
chatMessageSchema.index({ job: 1, createdAt: 1 });

module.exports = mongoose.model("ChatMessage", chatMessageSchema);
