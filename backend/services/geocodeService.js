// Server-side reverse geocoding (free OpenStreetMap Nominatim).
// The server derives city/area from coordinates instead of trusting
// client-sent text. Results are cached; failures return null and the
// caller falls back to the service-area city. Disable with
// REVERSE_GEOCODE=off (used in tests / offline deploys).
const cache = new Map();
let lastRequestAt = 0;

const parsePlace = (address = {}) => {
    const city =
        address.city || address.town || address.village ||
        address.municipality || address.county || "";
    const area =
        address.suburb || address.neighbourhood || address.residential ||
        address.road || address.hamlet || "";
    return { city: String(city).trim(), area: String(area).trim() };
};

const reverseGeocode = async (latitude, longitude) => {
    if (process.env.REVERSE_GEOCODE === "off") return null;
    if (process.env.NODE_ENV === "test" && process.env.REVERSE_GEOCODE !== "on") return null;
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (cache.has(key)) return cache.get(key);
    try {
        const wait = Math.max(0, 1100 - (Date.now() - lastRequestAt));
        if (wait) await new Promise((r) => setTimeout(r, wait));
        lastRequestAt = Date.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
            {
                headers: {
                    Accept: "application/json",
                    "User-Agent": "NexServe/1.0 (home services marketplace)",
                },
                signal: controller.signal,
            }
        );
        clearTimeout(timer);
        if (!res.ok) return null;
        const data = await res.json();
        const place = parsePlace(data?.address || {});
        const result = place.city || place.area ? place : null;
        if (result) cache.set(key, result);
        return result;
    } catch {
        return null;
    }
};

module.exports = { reverseGeocode, parsePlace };
