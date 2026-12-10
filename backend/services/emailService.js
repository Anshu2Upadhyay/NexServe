/**
 * Free-tier-ready email abstraction. Configure EMAIL_WEBHOOK_URL (for
 * example a free transactional provider's HTTP API) plus optional
 * EMAIL_WEBHOOK_TOKEN / EMAIL_FROM. Without it, development logs only a
 * masked notice; the reset token is exposed to tests through the
 * in-memory outbox below and never returned by the HTTP API.
 */
const devOutbox = [];
const sendPasswordResetEmail = async ({ to, role, token, resetUrl }) => {
    const payload = { to, role, subject: "NexServe password reset", resetUrl, token };
    if (process.env.EMAIL_WEBHOOK_URL) {
        const response = await fetch(process.env.EMAIL_WEBHOOK_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(process.env.EMAIL_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.EMAIL_WEBHOOK_TOKEN}` } : {}),
            },
            body: JSON.stringify({ from: process.env.EMAIL_FROM || "NexServe", ...payload }),
        });
        if (!response.ok) throw new Error("Email provider rejected password reset email");
        return { delivered: true };
    }
    if (process.env.NODE_ENV !== "production") {
        devOutbox.push({ ...payload, createdAt: new Date() });
        console.info(`[dev email] password reset queued for ${to} (${role})`);
        return { delivered: false, dev: true };
    }
    console.warn("Password reset email not configured; set EMAIL_WEBHOOK_URL");
    return { delivered: false };
};
module.exports = { sendPasswordResetEmail, devOutbox };
