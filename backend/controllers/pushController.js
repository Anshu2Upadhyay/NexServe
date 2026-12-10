const PushSubscription = require("../models/PushSubscription");
const { isPushConfigured, getVapidPublicKey } = require("../services/pushService");

const getPushConfig = (req, res) => res.status(200).json({
    success: true,
    configured: isPushConfigured(),
    vapidPublicKey: getVapidPublicKey(),
});

const saveSubscription = async (req, res) => {
    try {
        const { endpoint, keys } = req.body?.subscription || req.body || {};
        if (!endpoint || !keys?.p256dh || !keys?.auth) {
            return res.status(400).json({ success: false, message: "A valid push subscription is required" });
        }
        const subscription = await PushSubscription.findOneAndUpdate(
            { endpoint },
            {
                $set: {
                    user: req.user.id,
                    role: req.user.role,
                    keys: { p256dh: keys.p256dh, auth: keys.auth },
                    userAgent: String(req.headers["user-agent"] || "").slice(0, 300),
                    lastSeenAt: new Date(),
                },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        return res.status(201).json({ success: true, subscriptionId: String(subscription._id) });
    } catch (error) {
        console.error("Save push subscription error:", error);
        return res.status(500).json({ success: false, message: "Could not save push subscription" });
    }
};

const deleteSubscription = async (req, res) => {
    try {
        const endpoint = req.body?.endpoint;
        if (!endpoint) return res.status(400).json({ success: false, message: "Endpoint is required" });
        await PushSubscription.deleteOne({ endpoint, user: req.user.id, role: req.user.role });
        return res.status(200).json({ success: true, message: "Push subscription removed" });
    } catch (error) {
        console.error("Delete push subscription error:", error);
        return res.status(500).json({ success: false, message: "Could not remove push subscription" });
    }
};

module.exports = { getPushConfig, saveSubscription, deleteSubscription };
