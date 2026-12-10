const Worker = require("../models/Worker");
const { parsePagination, paginationMeta } = require("../utils/pagination");
const { getServiceArea, distanceFromCenterKm } = require("../services/serviceAreaService");

// ======================================================
// GET AVAILABLE WORKERS FOR CUSTOMER
// GET /api/customers/workers
// ======================================================

const getCustomerWorkers = async (req, res) => {
    try {
        const {
            city,
            skill
        } = req.query || {};

        const query = { isAvailable: true, verificationStatus: "approved", isBlocked: { $ne: true } };

        // --------------------------------------------------
        // CITY / DISTRICT FILTER
        // --------------------------------------------------

        if (city) {
            query.city = {
                $regex: String(city).trim(),
                $options: "i"
            };
        }

        // --------------------------------------------------
        // SKILL FILTER
        // --------------------------------------------------

        if (skill) {
            query.skills = {
                $elemMatch: {
                    $regex: String(skill).trim(),
                    $options: "i"
                }
            };
        }

        // --------------------------------------------------
        // FETCH WORKERS
        // --------------------------------------------------

        const pagination = parsePagination(req);
        const area = await getServiceArea();
        const all = await Worker.find(query)
            .select("name phone city area skills experience rating completedJobs isAvailable location")
            .sort({ rating: -1, completedJobs: -1 }).limit(500);
        const inside = all.filter((w) => {
            const d = distanceFromCenterKm(area, w.location?.latitude, w.location?.longitude);
            return d !== null && d <= area.radiusKm;
        });
        const workers = inside.slice(pagination.skip, pagination.skip + pagination.limit);
        return res.status(200).json({ success: true, count: workers.length, pagination: paginationMeta(pagination, inside.length), workers });

    } catch (error) {
        console.error(
            "Get customer workers error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to load available workers."
        });
    }
};


// ======================================================
// EXPORTS
// ======================================================

module.exports = {
    getCustomerWorkers
};