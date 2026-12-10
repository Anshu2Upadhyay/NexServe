const ChatMessage = require("../models/ChatMessage");
const Job = require("../models/Job");

/** Chat is open while the job is active; after completion/cancel it is read-only. */
const CHAT_ACTIVE_STATUSES = ["accepted", "on_the_way", "arrived", "otp_verified", "in_progress"];

const loadJobForChat = async (user, jobId) => {
    const job = await Job.findById(jobId).select("customer assignedWorker status title");
    if (!job) return { error: "Job not found", status: 404 };
    const uid = String(user.id);
    const isCustomer = user.role === "customer" && String(job.customer) === uid;
    const isWorker = user.role === "worker" && job.assignedWorker && String(job.assignedWorker) === uid;
    const isAdmin = user.role === "admin";
    if (!isCustomer && !isWorker && !isAdmin) {
        return { error: "You do not have access to this chat", status: 403 };
    }
    return { job, isCustomer, isWorker, isAdmin };
};

const serializeMessage = (message) => ({
    id: String(message._id),
    job: String(message.job),
    sender: String(message.sender),
    senderRole: message.senderRole,
    text: message.text,
    readBy: (message.readBy || []).map(String),
    createdAt: message.createdAt,
});

const listMessages = async (user, jobId) => {
    const access = await loadJobForChat(user, jobId);
    if (access.error) return access;
    const messages = await ChatMessage.find({ job: jobId }).sort({ createdAt: 1 }).limit(300);
    const unreadCount = messages.filter(
        (m) => String(m.sender) !== String(user.id) && !(m.readBy || []).map(String).includes(String(user.id))
    ).length;
    return {
        job: access.job,
        messages: messages.map(serializeMessage),
        unreadCount,
        canSend: Boolean((access.isCustomer || access.isWorker) && CHAT_ACTIVE_STATUSES.includes(access.job.status)),
        readOnly: !CHAT_ACTIVE_STATUSES.includes(access.job.status),
    };
};

const sendMessage = async (user, jobId, rawText) => {
    const access = await loadJobForChat(user, jobId);
    if (access.error) return access;
    if (access.isAdmin) return { error: "Admins can read chat history but cannot send messages", status: 403 };
    if (!CHAT_ACTIVE_STATUSES.includes(access.job.status)) {
        return { error: "Chat is read-only after the job ends", status: 409 };
    }
    const text = String(rawText || "").trim().slice(0, 1000);
    if (!text) return { error: "Message cannot be empty", status: 400 };
    const message = await ChatMessage.create({
        job: jobId,
        sender: user.id,
        senderRole: user.role,
        text,
        readBy: [user.id],
    });
    const payload = { jobId: String(jobId), message: serializeMessage(message) };
    try {
        const { emitToUser } = require("../realtime/socket");
        const otherId = access.isCustomer ? access.job.assignedWorker : access.job.customer;
        const otherRole = access.isCustomer ? "worker" : "customer";
        if (otherId) emitToUser(otherRole, otherId, "chat:message", payload);
    } catch { /* realtime is best-effort; history is in DB */ }
    return { message: payload.message, job: access.job };
};

const markRead = async (user, jobId) => {
    const access = await loadJobForChat(user, jobId);
    if (access.error) return access;
    await ChatMessage.updateMany(
        { job: jobId, sender: { $ne: user.id } },
        { $addToSet: { readBy: user.id } }
    );
    return { ok: true };
};

module.exports = { CHAT_ACTIVE_STATUSES, loadJobForChat, listMessages, sendMessage, markRead, serializeMessage };
