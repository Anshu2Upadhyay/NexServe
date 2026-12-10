const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Worker = require("../models/Worker");
const Admin = require("../models/Admin");

const accountFor = async (decoded) => {
    const Model = decoded.role === "customer" ? User : decoded.role === "worker" ? Worker : decoded.role === "admin" ? Admin : null;
    if (!Model) return null;
    return Model.findById(decoded.id).select("tokenVersion isBlocked role");
};

const protect = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({ success: false, message: "Authentication required" });
        }
        const decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
        const account = await accountFor(decoded);
        if (!account || Number(account.tokenVersion || 0) !== Number(decoded.tokenVersion || 0)) {
            return res.status(401).json({ success: false, message: "Session expired. Please login again" });
        }
        if (account.isBlocked) {
            return res.status(403).json({ success: false, message: "This account has been blocked" });
        }
        req.user = { id: decoded.id, role: decoded.role };
        return next();
    } catch (error) {
        return res.status(401).json({ success: false, message: "Invalid or expired token" });
    }
};

const authorize = (...allowedRoles) => (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({ success: false, message: "You are not authorized to access this resource" });
    }
    return next();
};
module.exports = { protect, authorize };
