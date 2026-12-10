const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());
const isPhone = (v) => /^[+]?[\d\s()-]{10,16}$/.test(String(v || "").trim()) && String(v).replace(/\D/g, "").length >= 10;
const passwordError = (v) => {
    const p = String(v || "");
    if (p.length < 8) return "Password must contain at least 8 characters";
    if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "Password must contain at least one letter and one number";
    return null;
};
const cleanString = (v, max = 200) => String(v || "").trim().slice(0, max);
const validCoordinates = (lat, lng) => {
    if (lat === undefined || lat === null || lat === "" || lng === undefined || lng === null || lng === "") return false;
    const a = Number(lat), b = Number(lng);
    return Number.isFinite(a) && Number.isFinite(b) && a >= -90 && a <= 90 && b >= -180 && b <= 180;
};
module.exports = { isEmail, isPhone, passwordError, cleanString, validCoordinates };
