const JobDispatch = require("../models/JobDispatch");
const Job = require("../models/Job");
const Worker = require("../models/Worker");
const { calculateDistance } = require("./locationService");
const { getRequiredSkill } = require("../utils/skillMap");
const { createNotification } = require("./notificationService");
const { emitToUser, emitJobStatus } = require("../realtime/socket");
const { getServiceArea, distanceFromCenterKm } = require("./serviceAreaService");

const DISPATCH_TIMEOUT_MS = 30 * 1000;
const DISPATCH_RADII = [3, 5, 8];

const normalize = (value) => String(value || "").trim().toLowerCase();

const validCoordinates = (location) => {
    const latitude = Number(location?.latitude);
    const longitude = Number(location?.longitude);

    return Number.isFinite(latitude) && Number.isFinite(longitude);
};

const matchesSkill = (worker, job) => {
    const acceptedSkills = [
        job.requiredSkill,
        job.category,
        getRequiredSkill(job.category, ""),
    ]
        .filter(Boolean)
        .map(normalize);

    return Array.isArray(worker.skills) && worker.skills.some((skill) =>
        acceptedSkills.includes(normalize(skill))
    );
};

const getEligibleWorkers = async (job) => {
    const area = await getServiceArea();
    const jobDistance = distanceFromCenterKm(area, job.location?.latitude, job.location?.longitude);
    if (!area.isActive || jobDistance === null || jobDistance > area.radiusKm) return [];
    const workers = await Worker.find({
        isAvailable: true,
        isBlocked: { $ne: true },
        verificationStatus: "approved",
    }).select("location skills isAvailable");

    return workers
        .filter((worker) =>
            matchesSkill(worker, job) &&
            validCoordinates(worker.location) &&
            distanceFromCenterKm(area, worker.location.latitude, worker.location.longitude) <= area.radiusKm &&
            validCoordinates(job.location)
        )
        .map((worker) => ({
            worker,
            distance: calculateDistance(
                worker.location.latitude,
                worker.location.longitude,
                job.location.latitude,
                job.location.longitude
            ),
        }))
        .filter((entry) => entry.distance <= DISPATCH_RADII.at(-1))
        .sort((a, b) => a.distance - b.distance);
};

const dispatchJob = async (job, notify = createNotification) => {
    const eligible = await getEligibleWorkers(job);
    const existing = await JobDispatch.find({ job: job._id })
        .select("worker status");
    const alreadyDispatched = new Set(
        existing
            .filter((record) => record.status !== "cancelled")
            .map((record) => String(record.worker))
    );
    const freshEligible = eligible.filter((entry) =>
        !alreadyDispatched.has(String(entry.worker._id))
    );
    const radiusRound = eligible.length
        ? DISPATCH_RADII.find((radius) => freshEligible.some((entry) => entry.distance <= radius))
        : null;

    if (!radiusRound) {
        return { dispatches: [], radiusRound: null };
    }

    const selected = freshEligible.filter((entry) => entry.distance <= radiusRound);
    const expiresAt = new Date(Date.now() + DISPATCH_TIMEOUT_MS);
    const dispatches = [];

    for (const entry of selected) {
        const dispatch = await JobDispatch.findOneAndUpdate(
            { job: job._id, worker: entry.worker._id },
            {
                $setOnInsert: {
                    job: job._id,
                    worker: entry.worker._id,
                    status: "pending",
                    distance: Number(entry.distance.toFixed(2)),
                    radiusRound,
                    sentAt: new Date(),
                    expiresAt,
                },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        dispatches.push(dispatch);

        await notify({
            recipient: entry.worker._id,
            recipientRole: "worker",
            type: "job_available",
            title: "New Service Request",
            message: `${job.title} is ${entry.distance.toFixed(1)} km away. Accept within 30 seconds.`,
            job: job._id,
        });

        emitToUser("worker", entry.worker._id, "dispatch:request", {
            jobId: String(job._id),
            title: job.title,
            category: job.category,
            requiredSkill: job.requiredSkill,
            area: job.area,
            city: job.city,
            distance: Number(entry.distance.toFixed(2)),
            radiusRound,
            expiresAt: expiresAt.toISOString(),
            estimatedMinPrice: job.estimatedMinPrice,
            estimatedMaxPrice: job.estimatedMaxPrice,
        });
    }

    if (dispatches.length > 0) {
        // 30s me koi accept na kare to agla radius round khud chalega
        // aur customer ko socket par live status milega.
        const timer = setTimeout(() => {
            expireAndFinalizeDispatches(job._id).catch((error) =>
                console.error("Dispatch expiry error:", error.message)
            );
        }, DISPATCH_TIMEOUT_MS + 1000);
        if (typeof timer.unref === "function") timer.unref();
    }

    return { dispatches, radiusRound };
};

const expireDispatches = async (jobId) => {
    const now = new Date();
    const expiring = await JobDispatch.find({
        job: jobId,
        status: "pending",
        expiresAt: { $lte: now },
    }).select("worker");
    await JobDispatch.updateMany(
        {
            job: jobId,
            status: "pending",
            expiresAt: { $lte: now },
        },
        {
            $set: { status: "expired", respondedAt: now },
        }
    );

    for (const record of expiring) {
        emitToUser("worker", record.worker, "dispatch:cancelled", {
            jobId: String(jobId),
            reason: "expired",
        });
    }

    return JobDispatch.find({ job: jobId });
};

const expireAndFinalizeDispatches = async (jobId) => {
    const records = await expireDispatches(jobId);
    const hasRecords = records.length > 0;
    const exhausted = records.every((record) =>
        ["rejected", "expired", "cancelled"].includes(record.status)
    );

    if (hasRecords && exhausted) {
        const job = await Job.findOne({
            _id: jobId,
            assignedWorker: null,
            status: { $in: ["posted", "searching"] },
        });

        if (job) {
            const nextRound = await dispatchJob(job);

            job.status = nextRound.dispatches.length
                ? "searching"
                : "no_worker_found";

            await job.save();
            emitJobStatus(job, {
                radiusRound: nextRound.radiusRound,
                dispatchCount: nextRound.dispatches.length,
            });
        }
    }

    return records;
};

const rejectDispatch = async (jobId, workerId) => {
    return JobDispatch.findOneAndUpdate(
        {
            job: jobId,
            worker: workerId,
            status: "pending",
        },
        {
            $set: { status: "rejected", respondedAt: new Date() },
        },
        { new: true }
    );
};

const acceptDispatch = async (jobId, workerId) => {
    await JobDispatch.findOneAndUpdate(
        { job: jobId, worker: workerId, status: "pending" },
        { $set: { status: "accepted", respondedAt: new Date() } },
        { new: true }
    );

    const others = await JobDispatch.find({
        job: jobId,
        worker: { $ne: workerId },
        status: "pending",
    }).select("worker");

    await JobDispatch.updateMany(
        {
            job: jobId,
            worker: { $ne: workerId },
            status: "pending",
        },
        { $set: { status: "cancelled", respondedAt: new Date() } }
    );

    for (const other of others) {
        emitToUser("worker", other.worker, "dispatch:cancelled", {
            jobId: String(jobId),
            reason: "assigned_to_another_worker",
        });
    }
};

module.exports = {
    DISPATCH_TIMEOUT_MS,
    DISPATCH_RADII,
    dispatchJob,
    expireDispatches,
    expireAndFinalizeDispatches,
    rejectDispatch,
    acceptDispatch,
};
