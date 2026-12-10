const ServiceArea = require("../models/ServiceArea");
const { getServiceArea, clearServiceAreaCache, publicArea, isInsideServiceArea } = require("../services/serviceAreaService");
const { cleanString, validCoordinates } = require("../utils/validation");

const getPublicServiceArea = async (req, res) => {
    try {
        const area = await getServiceArea();
        let location = null;
        if (req.query.latitude !== undefined && req.query.longitude !== undefined) {
            const check = await isInsideServiceArea(req.query.latitude, req.query.longitude);
            location = { inside: check.inside, distanceKm: check.distanceKm === null ? null : Number(check.distanceKm.toFixed(2)) };
        }
        return res.json({ success: true, serviceArea: publicArea(area), location });
    } catch (e) { console.error(e); return res.status(500).json({ success: false, message: "Unable to load service area" }); }
};
const updateServiceArea = async (req, res) => {
    try {
        const city = cleanString(req.body?.city, 80);
        const latitude = Number(req.body?.center?.latitude ?? req.body?.latitude);
        const longitude = Number(req.body?.center?.longitude ?? req.body?.longitude);
        const radiusKm = Number(req.body?.radiusKm);
        if (!city || !validCoordinates(latitude, longitude) || !Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 100) {
            return res.status(400).json({ success: false, message: "City, valid center coordinates and radius 1-100 km are required" });
        }
        const area = await ServiceArea.findOneAndUpdate(
            { key: "default" },
            { $set: { city, center: { latitude, longitude }, radiusKm, isActive: req.body?.isActive !== false } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        clearServiceAreaCache();
        return res.json({ success: true, serviceArea: publicArea(area) });
    } catch (e) { console.error(e); return res.status(500).json({ success: false, message: "Unable to update service area" }); }
};
module.exports = { getPublicServiceArea, updateServiceArea };
