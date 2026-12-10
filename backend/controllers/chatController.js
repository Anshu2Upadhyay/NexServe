const { listMessages, sendMessage, markRead } = require("../services/chatService");
const { createNotification } = require("../services/notificationService");

const getJobMessages = async (req, res) => {
    const result = await listMessages(req.user, req.params.jobId);
    if (result.error) return res.status(result.status).json({ success: false, message: result.error });
    return res.status(200).json({
        success: true,
        messages: result.messages,
        unreadCount: result.unreadCount,
        canSend: result.canSend,
        readOnly: result.readOnly,
        jobStatus: result.job.status,
    });
};

const postJobMessage = async (req, res) => {
    const result = await sendMessage(req.user, req.params.jobId, req.body?.text);
    if (result.error) return res.status(result.status).json({ success: false, message: result.error });
    const otherId = req.user.role === "customer" ? result.job.assignedWorker : result.job.customer;
    const otherRole = req.user.role === "customer" ? "worker" : "customer";
    if (otherId) {
        createNotification({
            recipient: otherId,
            recipientRole: otherRole,
            type: "chat_message",
            title: "New message",
            message: result.message.text.slice(0, 120),
            job: req.params.jobId,
            url: otherRole === "customer" ? `/customer/track/${req.params.jobId}` : `/worker/jobs/${req.params.jobId}`,
        }).catch(() => {});
    }
    return res.status(201).json({ success: true, message: result.message });
};

const markJobMessagesRead = async (req, res) => {
    const result = await markRead(req.user, req.params.jobId);
    if (result.error) return res.status(result.status).json({ success: false, message: result.error });
    return res.status(200).json({ success: true });
};

module.exports = { getJobMessages, postJobMessage, markJobMessagesRead };
