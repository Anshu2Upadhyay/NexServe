const mongoose = require("mongoose");
const Worker = require("../models/Worker");
const Job = require("../models/Job");
const { getRequiredSkill } = require("../utils/skillMap");
const { expireAndFinalizeDispatches } = require("../services/dispatchService");
const { isInsideServiceArea, publicArea } = require("../services/serviceAreaService");
const { parsePagination, paginationMeta } = require("../utils/pagination");
const { safeMeta } = require("./workerDocumentController");
const LedgerEntry = require("../models/LedgerEntry");
const { publicLedgerEntry } = require("../services/ledgerService");


// ======================================================
// CONSTANTS
// ======================================================

const SERVICE_RADIUS_KM = 5;

const AVAILABLE_JOB_STATUSES = [
    "posted",
    "searching"
];


// ======================================================
// HELPERS
// ======================================================

const normalize = (value) => {
    return String(value || "")
        .trim()
        .toLowerCase();
};


const hasValidCoordinates = (latitude, longitude) => {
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


const getWorkerCoordinates = (worker) => {
    const latitude = worker?.location?.latitude;
    const longitude = worker?.location?.longitude;

    if (!hasValidCoordinates(latitude, longitude)) {
        return null;
    }

    return {
        latitude: Number(latitude),
        longitude: Number(longitude)
    };
};


const getJobCoordinates = (job) => {
    const latitude =
        job?.location?.latitude ??
        job?.latitude;

    const longitude =
        job?.location?.longitude ??
        job?.longitude;

    if (!hasValidCoordinates(latitude, longitude)) {
        return null;
    }

    return {
        latitude: Number(latitude),
        longitude: Number(longitude)
    };
};


// Haversine distance in KM
const calculateDistance = (
    latitude1,
    longitude1,
    latitude2,
    longitude2
) => {
    const toRadians = (degree) => {
        return degree * (Math.PI / 180);
    };

    const earthRadiusKm = 6371;

    const dLat = toRadians(latitude2 - latitude1);
    const dLng = toRadians(longitude2 - longitude1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(latitude1)) *
        Math.cos(toRadians(latitude2)) *
        Math.sin(dLng / 2) ** 2;

    const c =
        2 *
        Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

    return earthRadiusKm * c;
};


const getDistanceBetweenWorkerAndJob = (worker, job) => {
    const workerLocation = getWorkerCoordinates(worker);
    const jobLocation = getJobCoordinates(job);

    if (!workerLocation || !jobLocation) {
        return null;
    }

    return calculateDistance(
        workerLocation.latitude,
        workerLocation.longitude,
        jobLocation.latitude,
        jobLocation.longitude
    );
};


const isSameDistrict = (workerCity, jobCity) => {
    return normalize(workerCity) === normalize(jobCity);
};


const isWithinServiceRadius = (distance) => {
    return (
        Number.isFinite(distance) &&
        distance <= SERVICE_RADIUS_KM
    );
};


const getWorkerId = (req) => {
    return req.user?.id || req.user?._id;
};


// ======================================================
// GET WORKER PROFILE
// ======================================================

const getMyProfile = async (req, res) => {
    try {
        const workerId = getWorkerId(req);

        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const worker = await Worker.findById(workerId).select("-password");

        if (!worker) {
            return res.status(404).json({
                success: false,
                message: "Worker not found"
            });
        }

        const workerObj = worker.toObject();
        workerObj.documents = {
            profilePhoto: safeMeta(worker.profilePhoto),
            identityDocument: safeMeta(worker.identityDocument),
        };
        return res.status(200).json({ success: true, worker: workerObj });

    } catch (error) {
        console.error("getMyProfile error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch worker profile",
            error: error.message
        });
    }
};


// ======================================================
// UPDATE WORKER PROFILE
// ======================================================

const updateMyProfile = async (req, res) => {
    try {
        const workerId = getWorkerId(req);

        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const worker = await Worker.findById(workerId);

        if (!worker) {
            return res.status(404).json({
                success: false,
                message: "Worker not found"
            });
        }

        const {
            name,
            phone,
            skills,
            experience,
            upiId
        } = req.body;

        if (
            req.body?.city !== undefined ||
            req.body?.area !== undefined
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "Worker address is permanent. Contact Customer Care to request a change."
            });
        }


        // ----------------------------------------------
        // BASIC PROFILE FIELDS
        // ----------------------------------------------

        if (name !== undefined) {
            const value = String(name).trim();

            if (!value) {
                return res.status(400).json({
                    success: false,
                    message: "Name cannot be empty"
                });
            }

            worker.name = value;
        }


        if (phone !== undefined) {
            const value = String(phone).trim();

            if (!value) {
                return res.status(400).json({
                    success: false,
                    message: "Phone cannot be empty"
                });
            }

            worker.phone = value;
        }


        // ----------------------------------------------
        // SKILLS
        // ----------------------------------------------

        if (skills !== undefined) {
            let normalizedSkills = [];

            if (Array.isArray(skills)) {
                normalizedSkills = skills
                    .map((skill) => String(skill).trim())
                    .filter(Boolean);
            } else if (typeof skills === "string") {
                normalizedSkills = skills
                    .split(",")
                    .map((skill) => skill.trim())
                    .filter(Boolean);
            }

            worker.skills = [
                ...new Set(normalizedSkills)
            ];
        }


        // ----------------------------------------------
        // EXPERIENCE
        // ----------------------------------------------

        if (experience !== undefined) {
            const numericExperience = Number(experience);

            if (
                !Number.isFinite(numericExperience) ||
                numericExperience < 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Experience must be a valid non-negative number"
                });
            }

            worker.experience = numericExperience;
        }


        if (upiId !== undefined) {
            const value = String(upiId).trim().toLowerCase();
            if (value && !/^[a-z0-9._-]{2,}@[a-z]{2,}$/i.test(value)) {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid UPI ID, for example yourname@okbank"
                });
            }
            worker.upiId = value;
        }

        await worker.save();

        const updatedWorker =
            await Worker.findById(worker._id).select("-password");

        return res.status(200).json({
            success: true,
            message: "Worker profile updated successfully",
            worker: updatedWorker
        });

    } catch (error) {
        console.error("updateMyProfile error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update worker profile",
            error: error.message
        });
    }
};


// ======================================================
// UPDATE WORKER AVAILABILITY
// ======================================================

const updateAvailability = async (req, res) => {
    try {
        const workerId = getWorkerId(req);

        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const { isAvailable } = req.body;

        if (typeof isAvailable !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "isAvailable must be true or false"
            });
        }

        const worker = await Worker.findById(workerId);

        if (!worker) {
            return res.status(404).json({
                success: false,
                message: "Worker not found"
            });
        }


        // Worker can go online only after GPS is available.
        if (isAvailable) {
            const coordinates =
                getWorkerCoordinates(worker);

            if (!coordinates) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Please update your current GPS location before going online"
                });
            }
        }


        worker.isAvailable = isAvailable;

        await worker.save();

        return res.status(200).json({
            success: true,
            message: isAvailable
                ? "Worker is now online"
                : "Worker is now offline",
            worker: {
                id: worker._id,
                isAvailable: worker.isAvailable,
                location: worker.location
            }
        });

    } catch (error) {
        console.error("updateAvailability error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update availability",
            error: error.message
        });
    }
};


// ======================================================
// UPDATE WORKER GPS LOCATION
// ======================================================

const updateLocation = async (req, res) => {
    try {
        const workerId = getWorkerId(req);

        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const latitude = Number(req.body?.latitude);
        const longitude = Number(req.body?.longitude);

        if (!hasValidCoordinates(latitude, longitude)) {
            return res.status(400).json({
                success: false,
                message:
                    "Latitude and longitude must be valid numbers"
            });
        }

        const worker = await Worker.findById(workerId);

        if (!worker) {
            return res.status(404).json({
                success: false,
                message: "Worker not found"
            });
        }

        worker.location = {
            latitude,
            longitude,
            updatedAt: new Date()
        };

        await worker.save();

        return res.status(200).json({
            success: true,
            message: "Worker location updated successfully",
            location: worker.location
        });

    } catch (error) {
        console.error("updateLocation error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update worker location",
            error: error.message
        });
    }
};


// ======================================================
// WORKER DASHBOARD
// ======================================================

const getWorkerDashboard = async (req, res) => {
    try {
        const workerId = getWorkerId(req);

        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const worker = await Worker.findById(workerId)
            .select("-password");

        if (!worker) {
            return res.status(404).json({
                success: false,
                message: "Worker not found"
            });
        }


        const workerLocation =
            getWorkerCoordinates(worker);


        let nearbyJobs = [];
        const geofence = workerLocation ? await isInsideServiceArea(workerLocation.latitude, workerLocation.longitude) : null;
        const startOfDay = new Date(); startOfDay.setHours(0,0,0,0);
        const [todayAgg, todayJobs] = await Promise.all([
            LedgerEntry.aggregate([{ $match: { worker: worker._id, type: "job_payment", status: { $in: ["paid", "settled"] }, paidAt: { $gte: startOfDay } } }, { $group: { _id: null, total: { $sum: "$workerAmount" }, count: { $sum: 1 } } }]),
            Job.countDocuments({ assignedWorker: worker._id, createdAt: { $gte: startOfDay } }),
        ]);

        if (
            worker.isAvailable && worker.verificationStatus === "approved" && geofence?.inside &&
            workerLocation &&
            Array.isArray(worker.skills) &&
            worker.skills.length > 0
        ) {

            const jobs = await Job.find({
                status: {
                    $in: AVAILABLE_JOB_STATUSES
                },
                assignedWorker: null
            })
                .populate(
                    "customer",
                    "name phone email city area"
                )
                .sort({
                    createdAt: -1
                })
                .limit(100);


            nearbyJobs = jobs
                .filter((job) => {

                    const acceptedSkills = [
                        job.requiredSkill,
                        job.category,
                        getRequiredSkill(job.category, "")
                    ]
                        .filter(Boolean)
                        .map(normalize);

                    const skillMatch =
                        worker.skills.some(
                            (workerSkill) =>
                                acceptedSkills.includes(
                                    normalize(workerSkill)
                                )
                        );

                    if (!skillMatch) {
                        return false;
                    }

                    const distance =
                        getDistanceBetweenWorkerAndJob(
                            worker,
                            job
                        );

                    return isWithinServiceRadius(distance);
                })
                .map((job) => {

                    const distance =
                        getDistanceBetweenWorkerAndJob(
                            worker,
                            job
                        );

                    return {
                        ...job.toObject(),
                        distance: Number(
                            distance.toFixed(2)
                        )
                    };
                })
                .sort(
                    (a, b) =>
                        a.distance - b.distance
                );
        }


        return res.status(200).json({
            success: true,

            worker: {
                id: worker._id,
                name: worker.name,
                city: worker.city,
                area: worker.area,
                skills: worker.skills,
                experience: worker.experience,
                rating: worker.rating,
                acceptedJobs: worker.acceptedJobs,
                completedJobs: worker.completedJobs,
                isAvailable: worker.isAvailable,
                location: worker.location,
                districtChangeUsed: worker.districtChangeUsed,
                verificationStatus: worker.verificationStatus || "pending",
                documents: { profilePhoto: safeMeta(worker.profilePhoto), identityDocument: safeMeta(worker.identityDocument) }
            },

            stats: {
                acceptedJobs: worker.acceptedJobs,
                completedJobs: worker.completedJobs,
                rating: worker.rating,
                todayEarnings: todayAgg[0]?.total || 0,
                todayCompletedJobs: todayAgg[0]?.count || 0,
                todayJobs,
            },
            serviceArea: geofence ? { ...publicArea(geofence.area), inside: geofence.inside, distanceKm: geofence.distanceKm === null ? null : Number(geofence.distanceKm.toFixed(2)) } : null,
            nearbyJobs
        });

    } catch (error) {
        console.error("getWorkerDashboard error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to load worker dashboard",
            error: error.message
        });
    }
};


// ======================================================
// WORKER EARNINGS
// ======================================================

const getWorkerEarnings = async (req, res) => {
    try {
        const workerId = getWorkerId(req);
        if (!workerId) return res.status(401).json({ success: false, message: "Authentication required" });
        const pagination = parsePagination(req);
        const paidFilter = { worker: workerId, type: { $in: ["job_payment", "visiting_charge"] }, status: { $in: ["paid", "settled"] } };
        const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
        const startOfWeek = new Date(startOfDay); startOfWeek.setDate(startOfWeek.getDate() - 6);
        const [entries, total, sums, todayAgg, weekAgg, pendingAgg] = await Promise.all([
            LedgerEntry.find(paidFilter).populate("job", "title category")
                .sort({ paidAt: -1, createdAt: -1 }).skip(pagination.skip).limit(pagination.limit),
            LedgerEntry.countDocuments(paidFilter),
            LedgerEntry.aggregate([
                { $match: { worker: new mongoose.Types.ObjectId(workerId), type: { $in: ["job_payment", "visiting_charge"] }, status: { $in: ["paid", "settled"] } } },
                { $group: { _id: null, gross: { $sum: "$grossAmount" }, commission: { $sum: "$commissionAmount" }, net: { $sum: "$workerAmount" } } },
            ]),
            LedgerEntry.aggregate([
                { $match: { worker: new mongoose.Types.ObjectId(workerId), type: "job_payment", status: { $in: ["paid", "settled"] }, paidAt: { $gte: startOfDay } } },
                { $group: { _id: null, net: { $sum: "$workerAmount" }, count: { $sum: 1 } } },
            ]),
            LedgerEntry.aggregate([
                { $match: { worker: new mongoose.Types.ObjectId(workerId), type: "job_payment", status: { $in: ["paid", "settled"] }, paidAt: { $gte: startOfWeek } } },
                { $group: { _id: null, net: { $sum: "$workerAmount" } } },
            ]),
            // Commission the worker still has to settle with NexServe
            // (customer already paid the worker the full amount directly).
            LedgerEntry.aggregate([
                { $match: { worker: new mongoose.Types.ObjectId(workerId), type: "job_payment", status: "paid" } },
                { $group: { _id: null, commissionDue: { $sum: "$commissionAmount" }, count: { $sum: 1 } } },
            ]),
        ]);
        const jobs = entries.map((entry) => ({
            _id: entry.job?._id || entry.job,
            title: entry.job?.title || "Job",
            category: entry.job?.category || "",
            finalPrice: entry.grossAmount,
            commissionAmount: entry.commissionAmount,
            workerAmount: entry.workerAmount,
            paymentMethod: entry.paymentMethod,
            paymentStatus: entry.status,
            invoiceNumber: entry.invoiceNumber,
            paidAt: entry.paidAt,
            updatedAt: entry.updatedAt,
        }));
        return res.status(200).json({
            success: true,
            totalEarnings: sums[0]?.net || 0,
            grossEarnings: sums[0]?.gross || 0,
            totalCommission: sums[0]?.commission || 0,
            todayEarnings: todayAgg[0]?.net || 0,
            todayJobs: todayAgg[0]?.count || 0,
            weekEarnings: weekAgg[0]?.net || 0,
            pendingSettlement: pendingAgg[0]?.commissionDue || 0,
            pendingSettlementJobs: pendingAgg[0]?.count || 0,
            count: jobs.length,
            pagination: paginationMeta(pagination, total),
            jobs,
            ledger: entries.map(publicLedgerEntry),
        });
    } catch (error) {
        console.error("getWorkerEarnings error:", error);
        return res.status(500).json({ success: false, message: "Failed to load worker earnings", error: error.message });
    }
};


// ======================================================
// WORKER JOB SEARCH + FILTERS
// ======================================================

const searchWorkerJobs = async (req, res) => {
    try {
        const workerId = getWorkerId(req);

        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const worker = await Worker.findById(workerId)
            .select("-password");

        if (!worker) {
            return res.status(404).json({
                success: false,
                message: "Worker not found"
            });
        }


        // Worker must be online.
        if (!worker.isAvailable) {
            return res.status(400).json({
                success: false,
                message:
                    "Worker must be online to search nearby jobs",
                jobs: []
            });
        }


        const workerLocation =
            getWorkerCoordinates(worker);

        if (!workerLocation) {
            return res.status(400).json({
                success: false,
                message:
                    "Please update your GPS location first",
                jobs: []
            });
        }


        const geofence = await isInsideServiceArea(workerLocation.latitude, workerLocation.longitude);
        if (!geofence.inside) {
            return res.status(200).json({ success: true, count: 0, jobs: [], code: "OUTSIDE_SERVICE_AREA",
                message: `You are outside the service area. Move within ${geofence.area.radiusKm} km of ${geofence.area.city} to receive orders.` });
        }
        if (worker.verificationStatus !== "approved") {
            return res.status(200).json({ success: true, count: 0, jobs: [], message: "Your profile is pending admin verification. Jobs unlock after approval." });
        }

        // --------------------------------------------------
        // QUERY FILTERS
        // --------------------------------------------------

        const {
            urgency,
            minPrice,
            maxPrice,
            limit = 50
        } = req.query;


        const query = {
            status: {
                $in: AVAILABLE_JOB_STATUSES
            },
            assignedWorker: null
        };


        // All available statuses (posted/searching) are included;
        // dispatched jobs must stay visible to matching workers.


        // Jobs are matched to the worker's own skills below.
        // Workers cannot browse or filter by service category.

        // Urgency filter
        if (urgency) {
            query.urgency = {
                $regex: String(urgency),
                $options: "i"
            };
        }


        // Price filter
        const minimumPrice = Number(minPrice);
        const maximumPrice = Number(maxPrice);

        if (
            Number.isFinite(minimumPrice) ||
            Number.isFinite(maximumPrice)
        ) {

            query.$and = [];

            if (Number.isFinite(minimumPrice)) {
                query.$and.push({
                    $or: [
                        {
                            estimatedMinPrice: {
                                $gte: minimumPrice
                            }
                        },
                        {
                            "estimatedPrice.min": {
                                $gte: minimumPrice
                            }
                        }
                    ]
                });
            }

            if (Number.isFinite(maximumPrice)) {
                query.$and.push({
                    $or: [
                        {
                            estimatedMaxPrice: {
                                $lte: maximumPrice
                            }
                        },
                        {
                            "estimatedPrice.max": {
                                $lte: maximumPrice
                            }
                        }
                    ]
                });
            }
        }


        const pagination = parsePagination(req, Number(limit) || 20);


        const jobs = await Job.find(query)
            .populate(
                "customer",
                "name phone email city area"
            )
            .sort({
                createdAt: -1
            })
            .limit(200);

        await Promise.all(
            jobs.map((job) => expireAndFinalizeDispatches(job._id))
        );


        // --------------------------------------------------
        // ACTUAL GPS DISTANCE + WORKER SKILL MATCH
        // --------------------------------------------------

        const filteredJobs = jobs
            .filter((job) => {

                const jobSkill =
                    job.requiredSkill ||
                    job.category;

                const acceptedSkills = [
                    job.requiredSkill,
                    job.category,
                    getRequiredSkill(job.category, "")
                ]
                    .filter(Boolean)
                    .map(normalize);

                const workerHasSkill =
                    Array.isArray(worker.skills) &&
                    worker.skills.some(
                        (workerSkill) =>
                            acceptedSkills.includes(
                                normalize(workerSkill)
                            )
                    );

                if (!workerHasSkill) {
                    return false;
                }


                const distance =
                    getDistanceBetweenWorkerAndJob(
                        worker,
                        job
                    );

                return isWithinServiceRadius(distance);
            })
            .map((job) => {

                const distance =
                    getDistanceBetweenWorkerAndJob(
                        worker,
                        job
                    );

                return {
                    ...job.toObject(),
                    distance: Number(
                        distance.toFixed(2)
                    )
                };
            })
            .sort(
                (a, b) =>
                    a.distance - b.distance
            );


        const pageJobs = filteredJobs.slice(pagination.skip, pagination.skip + pagination.limit);
        return res.status(200).json({ success: true, count: pageJobs.length, radiusKm: SERVICE_RADIUS_KM, pagination: paginationMeta(pagination, filteredJobs.length), jobs: pageJobs });

    } catch (error) {
        console.error("searchWorkerJobs error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to search worker jobs",
            error: error.message
        });
    }
};


// ======================================================
// EXPORTS
// ======================================================

module.exports = {
    getMyProfile,
    updateMyProfile,
    updateAvailability,
    updateLocation,
    getWorkerDashboard,
    getWorkerEarnings,
    searchWorkerJobs
};