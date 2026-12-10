/**
 * NexServe realtime layer (Socket.IO, zero-cost self-hosted).
 *
 * Auth: JWT in handshake `auth.token` (or Authorization header).
 * Rooms: `user:<role>:<id>` for every socket, `job:<jobId>` after an
 * ownership-checked `job:join`.
 *
 * Server -> client events:
 *   job:status        { jobId, status, job? , ...extra }
 *   job:assigned      { jobId, status, job }
 *   job:cancelled     { jobId, status, cancelledBy }
 *   job:completed     { jobId, status, job }
 *   dispatch:request  { jobId, title, category, distance, radiusRound,
 *                       expiresAt, estimatedMinPrice, estimatedMaxPrice,
 *                       area, city }
 *   dispatch:cancelled{ jobId, reason }
 *   worker:location   { jobId, latitude, longitude, distanceKm,
 *                       etaMinutes, updatedAt }
 *   notification:new  { notification }
 *
 * Client -> server events:
 *   job:join          { jobId }            -> ack { ok }
 *   worker:location   { jobId, latitude, longitude } -> ack { ok, ... }
 *                     Only the assigned worker, only while the job is
 *                     accepted / on_the_way / arrived. Sharing stops
 *                     automatically at OTP verify, completion, cancel.
 */
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const Job = require("../models/Job");
const JobDispatch = require("../models/JobDispatch");
const Worker = require("../models/Worker");
const User = require("../models/User");
const Admin = require("../models/Admin");
const { calculateDistance } = require("../services/locationService");

const LOCATION_MIN_INTERVAL_MS = 2000;
const LOCATION_ACTIVE_STATUSES = ["accepted", "on_the_way", "arrived"];
// Rough city speed used only for an ETA estimate, not routing.
const ETA_SPEED_KMH = 25;

let io = null;

const userRoom = (role, id) => `user:${role}:${String(id)}`;
const jobRoom = (jobId) => `job:${String(jobId)}`;

const allowedOrigins = () =>
    process.env.CORS_ORIGIN
        ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean)
        : [
              "http://localhost:5173",
              "http://127.0.0.1:5173",
              "http://localhost:4173",
              "http://127.0.0.1:4173",
          ];

const validCoordinates = (latitude, longitude) => {
    const lat = Number(latitude);
    const lng = Number(longitude);
    return (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
    );
};

const etaMinutesFor = (distanceKm) =>
    Math.max(1, Math.round((distanceKm / ETA_SPEED_KMH) * 60));

/** Emit to one user's room. No-op when sockets are not initialised
 *  (e.g. unit tests that only mount the Express app). */
const emitToUser = (role, id, event, payload) => {
    if (!io || !role || !id) return false;
    io.to(userRoom(role, id)).emit(event, payload);
    return true;
};

/** Emit a job event to the customer, the assigned worker and the job room. */
const emitJobEvent = (job, event, extra = {}) => {
    if (!io || !job) return false;
    const jobId = String(job._id || job.id || "");
    if (!jobId) return false;
    const payload = { jobId, status: job.status, ...extra };
    io.to(jobRoom(jobId)).emit(event, payload);
    const customerId = job.customer?._id || job.customer;
    const workerId = job.assignedWorker?._id || job.assignedWorker;
    if (customerId) io.to(userRoom("customer", customerId)).emit(event, payload);
    if (workerId) io.to(userRoom("worker", workerId)).emit(event, payload);
    return true;
};

const serializeJob = (job) => {
    if (!job) return null;
    const obj = typeof job.toObject === "function" ? job.toObject() : { ...job };
    // OTP sirf customer ko REST details se milta hai; socket payload me
    // kabhi mat bhejo (worker bhi same room me ho sakta hai).
    delete obj.otp;
    return obj;
};

const emitJobStatus = (job, extra = {}) =>
    emitJobEvent(job, "job:status", { job: serializeJob(job), ...extra });

const canAccessJob = async (user, jobId) => {
    const job = await Job.findById(jobId).select("customer assignedWorker status");
    if (!job) return null;
    const uid = String(user.id);
    if (user.role === "admin") return job;
    if (user.role === "customer" && String(job.customer) === uid) return job;
    if (user.role === "worker" && job.assignedWorker && String(job.assignedWorker) === uid) {
        return job;
    }
    if (user.role === "worker") {
        const dispatch = await JobDispatch.findOne({
            job: jobId,
            worker: uid,
            status: "pending",
        }).select("_id");
        if (dispatch) return job;
    }
    return null;
};

const handleWorkerLocation = async (socket, data, ack) => {
    const reply = (payload) => {
        if (typeof ack === "function") ack(payload);
    };
    try {
        const { id: workerId, role } = socket.data.user;
        if (role !== "worker") {
            return reply({ ok: false, error: "Only workers can share location" });
        }
        const { jobId, latitude, longitude } = data || {};
        if (!jobId || !validCoordinates(latitude, longitude)) {
            return reply({ ok: false, error: "Invalid job or coordinates" });
        }

        const job = await Job.findOne({
            _id: jobId,
            assignedWorker: workerId,
            status: { $in: LOCATION_ACTIVE_STATUSES },
        });
        if (!job) {
            return reply({
                ok: false,
                error: "Location sharing is not active for this job",
            });
        }

        // Server-side throttle: har 2s se zyada frequent update ignore.
        // (Status check ke baad, taaki band sharing par ok na mile.)
        const now = Date.now();
        const last = socket.data.lastLocationAt?.[jobId] || 0;
        if (now - last < LOCATION_MIN_INTERVAL_MS) {
            return reply({ ok: true, throttled: true });
        }

        socket.data.lastLocationAt = {
            ...(socket.data.lastLocationAt || {}),
            [jobId]: now,
        };

        const lat = Number(latitude);
        const lng = Number(longitude);
        const updatedAt = new Date();
        job.workerLiveLocation = { latitude: lat, longitude: lng, updatedAt };
        job.liveTrackingActive = true;
        await job.save();
        await Worker.findByIdAndUpdate(workerId, {
            $set: {
                "location.latitude": lat,
                "location.longitude": lng,
                "location.updatedAt": updatedAt,
            },
        });

        const distanceKm = calculateDistance(
            lat,
            lng,
            job.location.latitude,
            job.location.longitude
        );
        const payload = {
            jobId: String(job._id),
            latitude: lat,
            longitude: lng,
            distanceKm: Number(distanceKm.toFixed(2)),
            etaMinutes: etaMinutesFor(distanceKm),
            updatedAt: updatedAt.toISOString(),
        };
        io.to(jobRoom(job._id)).emit("worker:location", payload);
        io.to(userRoom("customer", job.customer)).emit("worker:location", payload);
        return reply({ ok: true, ...payload });
    } catch (error) {
        console.error("worker:location error:", error.message);
        return reply({ ok: false, error: "Location update failed" });
    }
};

const initSocket = (httpServer) => {
    if (io) return io;
    io = new Server(httpServer, {
        cors: { origin: allowedOrigins(), credentials: true },
        transports: ["websocket", "polling"],
    });

    io.use(async (socket, next) => {
        try {
            const raw =
                socket.handshake.auth?.token ||
                String(socket.handshake.headers.authorization || "").replace(
                    /^Bearer\s+/i,
                    ""
                );
            if (!raw) return next(new Error("Authentication required"));
            const decoded = jwt.verify(raw, process.env.JWT_SECRET);
            if (!decoded?.id || !decoded?.role) {
                return next(new Error("Invalid token"));
            }
            const Model = decoded.role === "customer" ? User : decoded.role === "worker" ? Worker : decoded.role === "admin" ? Admin : null;
            if (!Model) return next(new Error("Invalid token"));
            const account = await Model.findById(decoded.id).select("tokenVersion isBlocked");
            if (!account || account.isBlocked || Number(account.tokenVersion || 0) !== Number(decoded.tokenVersion || 0)) {
                return next(new Error("Session expired. Please login again"));
            }
            socket.data.user = { id: String(decoded.id), role: decoded.role };
            return next();
        } catch {
            return next(new Error("Invalid or expired token"));
        }
    });

    io.on("connection", (socket) => {
        const { id, role } = socket.data.user;
        socket.join(userRoom(role, id));
        socket.emit("socket:ready", { role });

        socket.on("job:join", async (data, ack) => {
            const reply = (payload) => {
                if (typeof ack === "function") ack(payload);
            };
            try {
                const jobId = data?.jobId;
                if (!jobId) return reply({ ok: false, error: "jobId required" });
                const job = await canAccessJob(socket.data.user, jobId);
                if (!job) return reply({ ok: false, error: "Job access denied" });
                socket.join(jobRoom(jobId));
                return reply({ ok: true, status: job.status });
            } catch (error) {
                console.error("job:join error:", error.message);
                return reply({ ok: false, error: "Join failed" });
            }
        });

        socket.on("worker:location", (data, ack) =>
            handleWorkerLocation(socket, data, ack)
        );

        socket.on("chat:send", async (data, ack) => {
            const reply = (payload) => { if (typeof ack === "function") ack(payload); };
            try {
                const { sendMessage } = require("../services/chatService");
                const result = await sendMessage(socket.data.user, data?.jobId, data?.text);
                if (result.error) return reply({ ok: false, error: result.error });
                return reply({ ok: true, message: result.message });
            } catch (error) {
                console.error("chat:send error:", error.message);
                return reply({ ok: false, error: "Message could not be sent" });
            }
        });
    });

    return io;
};

const getIO = () => io;

// Tests ke liye: server band karte waqt singleton reset.
const closeSocket = async () => {
    if (!io) return;
    const current = io;
    io = null;
    await new Promise((resolve) => current.close(resolve));
};

module.exports = {
    initSocket,
    getIO,
    closeSocket,
    emitToUser,
    emitJobEvent,
    emitJobStatus,
    serializeJob,
    userRoom,
    jobRoom,
    LOCATION_ACTIVE_STATUSES,
};
