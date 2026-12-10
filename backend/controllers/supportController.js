const SupportTicket = require("../models/SupportTicket");
const Job = require("../models/Job");
const Admin = require("../models/Admin");
const User = require("../models/User");
const Worker = require("../models/Worker");
const { createNotification } = require("../services/notificationService");
const { parsePagination, paginationMeta } = require("../utils/pagination");

const CATEGORIES = ["payment", "worker_behaviour", "quality", "other"];
const STATUSES = ["open", "in_progress", "resolved"];

const nameFor = async (user) => {
    const Model = user.role === "customer" ? User : user.role === "worker" ? Worker : Admin;
    const account = await Model.findById(user.id).select("name").lean();
    return account?.name || "";
};

const notifyAdmins = async (ticket, title, message) => {
    const admins = await Admin.find({}).select("_id").lean();
    await Promise.all(admins.map((admin) => createNotification({
        recipient: admin._id, recipientRole: "admin", type: "support",
        title, message, job: ticket.job || null, url: "/admin/support",
    })));
};

const createTicket = async (req, res) => {
    try {
        const { category, subject, message, jobId } = req.body || {};
        const cleanSubject = String(subject || "").trim().slice(0, 160);
        const cleanMessage = String(message || "").trim().slice(0, 2000);
        if (cleanSubject.length < 3 || cleanMessage.length < 5) {
            return res.status(400).json({ success: false, message: "Please add a subject and describe the issue" });
        }
        let job = null;
        if (jobId) {
            job = await Job.findById(jobId).select("customer assignedWorker");
            const uid = String(req.user.id);
            const owns = job && (String(job.customer) === uid || String(job.assignedWorker || "") === uid);
            if (!owns) return res.status(403).json({ success: false, message: "That job does not belong to you" });
        }
        const ticket = await SupportTicket.create({
            user: req.user.id,
            userRole: req.user.role,
            userName: await nameFor(req.user),
            job: job?._id || null,
            category: CATEGORIES.includes(category) ? category : "other",
            subject: cleanSubject,
            message: cleanMessage,
        });
        notifyAdmins(ticket, "New support ticket", cleanSubject).catch(() => {});
        return res.status(201).json({ success: true, ticket });
    } catch (error) {
        console.error("Create support ticket error:", error);
        return res.status(500).json({ success: false, message: "Could not create support ticket" });
    }
};

const getMyTickets = async (req, res) => {
    const pagination = parsePagination(req);
    const filter = { user: req.user.id, userRole: req.user.role };
    const [tickets, total] = await Promise.all([
        SupportTicket.find(filter).sort({ updatedAt: -1 }).skip(pagination.skip).limit(pagination.limit),
        SupportTicket.countDocuments(filter),
    ]);
    return res.status(200).json({ success: true, tickets, pagination: paginationMeta(pagination, total) });
};

const loadTicket = async (req) => {
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) return { error: "Support ticket not found", status: 404 };
    const owns = String(ticket.user) === String(req.user.id) && ticket.userRole === req.user.role;
    if (!owns && req.user.role !== "admin") return { error: "You do not have access to this ticket", status: 403 };
    return { ticket };
};

const getTicket = async (req, res) => {
    const { ticket, error, status } = await loadTicket(req);
    if (error) return res.status(status).json({ success: false, message: error });
    return res.status(200).json({ success: true, ticket });
};

const replyToTicket = async (req, res) => {
    const { ticket, error, status } = await loadTicket(req);
    if (error) return res.status(status).json({ success: false, message: error });
    const text = String(req.body?.text || "").trim().slice(0, 2000);
    if (!text) return res.status(400).json({ success: false, message: "Reply cannot be empty" });
    ticket.replies.push({
        author: req.user.id, authorRole: req.user.role,
        authorName: await nameFor(req.user), text,
    });
    ticket.lastReplyAt = new Date();
    if (req.user.role === "admin" && ticket.status === "open") ticket.status = "in_progress";
    if (req.user.role !== "admin" && ticket.status === "resolved") ticket.status = "open";
    await ticket.save();
    if (req.user.role === "admin") {
        createNotification({
            recipient: ticket.user, recipientRole: ticket.userRole, type: "support",
            title: "Support replied", message: text.slice(0, 120),
            job: ticket.job || null, url: "/support",
        }).catch(() => {});
    } else {
        notifyAdmins(ticket, "Support ticket updated", ticket.subject).catch(() => {});
    }
    return res.status(201).json({ success: true, ticket });
};

const getAdminTickets = async (req, res) => {
    const pagination = parsePagination(req);
    const filter = {};
    if (STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (CATEGORIES.includes(req.query.category)) filter.category = req.query.category;
    const [tickets, total, counts] = await Promise.all([
        SupportTicket.find(filter).sort({ updatedAt: -1 }).skip(pagination.skip).limit(pagination.limit),
        SupportTicket.countDocuments(filter),
        SupportTicket.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);
    return res.status(200).json({
        success: true, tickets, pagination: paginationMeta(pagination, total),
        counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    });
};

const updateAdminTicket = async (req, res) => {
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ success: false, message: "Support ticket not found" });
    if (!STATUSES.includes(req.body?.status)) {
        return res.status(400).json({ success: false, message: "Invalid ticket status" });
    }
    ticket.status = req.body.status;
    await ticket.save();
    createNotification({
        recipient: ticket.user, recipientRole: ticket.userRole, type: "support",
        title: "Support ticket updated",
        message: `Your ticket "${ticket.subject}" is now ${ticket.status.replace("_", " ")}.`,
        job: ticket.job || null, url: "/support",
    }).catch(() => {});
    return res.status(200).json({ success: true, ticket });
};

module.exports = { createTicket, getMyTickets, getTicket, replyToTicket, getAdminTickets, updateAdminTicket };
