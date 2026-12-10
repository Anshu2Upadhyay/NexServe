const Notification = require("../models/Notification");
const { emitToUser } = require("../realtime/socket");
const { sendPushToUser } = require("./pushService");

const urlFor = (recipientRole, job, url) => {
    if (url) return url;
    if (!job) return "/notifications";
    if (recipientRole === "customer") return `/customer/track/${job}`;
    if (recipientRole === "worker") return `/worker/jobs/${job}`;
    if (recipientRole === "admin") return "/admin/jobs";
    return "/notifications";
};

/**
 * In-app notification is always saved first; Web Push is a
 * best-effort extra and never breaks the job flow.
 */
const createNotification = async ({ recipient, recipientRole, type, title, message, job = null, url = "" }) => {
    try {
        if (!recipient) return null;
        const finalUrl = urlFor(recipientRole, job, url);
        const notification = await Notification.create({
            recipient, recipientRole, type, title, message, job, url: finalUrl,
        });
        emitToUser(recipientRole, recipient, "notification:new", { notification });
        sendPushToUser(recipientRole, recipient, {
            title, body: message, url: finalUrl, tag: `nexserve-${type}-${job || notification._id}`,
        }).catch(() => {});
        return notification;
    } catch (error) {
        console.error("Notification creation error:", error);
        return null;
    }
};

module.exports = { createNotification };
