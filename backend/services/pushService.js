/**
 * Web Push (VAPID, zero-cost). Keys come from the environment:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
 * Generate once with: npx web-push generate-vapid-keys
 * Without keys push is disabled gracefully; in-app notifications
 * always remain the source of truth.
 */
const webpush = require("web-push");
const PushSubscription = require("../models/PushSubscription");
const { log } = require("../utils/logger");

let senderOverride = null;

const vapidConfig = () => ({
    publicKey: process.env.VAPID_PUBLIC_KEY || "",
    privateKey: process.env.VAPID_PRIVATE_KEY || "",
    subject: process.env.VAPID_SUBJECT || "mailto:support@nexserve.local",
});

const isPushConfigured = () => {
    const { publicKey, privateKey } = vapidConfig();
    return Boolean(publicKey && privateKey);
};

const getVapidPublicKey = () => vapidConfig().publicKey || null;

const defaultSender = async (subscription, payload) => {
    const { publicKey, privateKey, subject } = vapidConfig();
    webpush.setVapidDetails(subject, publicKey, privateKey);
    return webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: subscription.keys },
        JSON.stringify(payload),
        { TTL: 60 * 60 }
    );
};

/** Test hook: inject a fake sender to verify the send code path. */
const _setSenderForTest = (fn) => { senderOverride = fn; };

const sendPushToUser = async (role, userId, payload) => {
    if (!role || !userId) return { sent: 0, failed: 0, configured: isPushConfigured() };
    if (!isPushConfigured() && !senderOverride) {
        return { sent: 0, failed: 0, configured: false };
    }
    const subscriptions = await PushSubscription.find({ user: userId, role }).lean();
    let sent = 0;
    let failed = 0;
    for (const subscription of subscriptions) {
        try {
            await (senderOverride || defaultSender)(subscription, payload);
            sent += 1;
        } catch (error) {
            failed += 1;
            const status = error?.statusCode || error?.status;
            if (status === 404 || status === 410) {
                await PushSubscription.deleteOne({ _id: subscription._id }).catch(() => {});
            } else {
                log("error", "push send failed", { status: status || null, error: error.message });
            }
        }
    }
    return { sent, failed, configured: true };
};

module.exports = { isPushConfigured, getVapidPublicKey, sendPushToUser, _setSenderForTest };
