const ServiceArea = require("../models/ServiceArea");
const { calculateDistance } = require("./locationService");

const envDefault = () => ({
    city: process.env.SERVICE_AREA_CITY || "Gorakhpur",
    center: {
        latitude: Number(process.env.SERVICE_AREA_LAT || 26.7606),
        longitude: Number(process.env.SERVICE_AREA_LNG || 83.3732),
    },
    radiusKm: Number(process.env.SERVICE_AREA_RADIUS_KM || 15),
    isActive: true,
});

let cache = null;
let cacheAt = 0;
const getServiceArea = async () => {
    if (cache && Date.now() - cacheAt < 30000) return cache;
    let area = await ServiceArea.findOne({ key: "default" }).lean();
    if (!area) {
        area = (await ServiceArea.create({ key: "default", ...envDefault() })).toObject();
    }
    cache = area; cacheAt = Date.now();
    return area;
};
const clearServiceAreaCache = () => { cache = null; cacheAt = 0; };
const distanceFromCenterKm = (area, latitude, longitude) => {
    const lat = Number(latitude), lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return calculateDistance(area.center.latitude, area.center.longitude, lat, lng);
};
const isInsideServiceArea = async (latitude, longitude) => {
    const area = await getServiceArea();
    if (!area.isActive) return { inside: false, area, distanceKm: null };
    const distanceKm = distanceFromCenterKm(area, latitude, longitude);
    return { inside: distanceKm !== null && distanceKm <= area.radiusKm, area, distanceKm };
};
const publicArea = (area) => ({
    city: area.city,
    center: area.center,
    radiusKm: area.radiusKm,
    isActive: area.isActive,
});
module.exports = { getServiceArea, clearServiceAreaCache, isInsideServiceArea, distanceFromCenterKm, publicArea, envDefault };
