const mongoose = require("mongoose");

const pushSubscriptionSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
        role: { type: String, enum: ["customer", "worker", "admin"], required: true },
        endpoint: { type: String, required: true, unique: true },
        keys: {
            p256dh: { type: String, required: true },
            auth: { type: String, required: true },
        },
        userAgent: { type: String, default: "" },
        lastSeenAt: { type: Date, default: Date.now },
    },
    { timestamps: true }
);
pushSubscriptionSchema.index({ user: 1, role: 1 });

module.exports = mongoose.model("PushSubscription", pushSubscriptionSchema);
