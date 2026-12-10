const bcrypt = require("bcryptjs");

const User = require("../models/User");
const Worker = require("../models/Worker");
const Admin = require("../models/Admin");
const generateToken = require("../utils/generateToken");
const debugLog = require("../utils/debugLog");
const crypto = require("crypto");
const { isEmail, isPhone, passwordError, cleanString, validCoordinates } = require("../utils/validation");
const { sendPasswordResetEmail } = require("../services/emailService");

// =====================================================
// HELPERS
// =====================================================

const normalizeEmail = (email) => {
    return String(email || "")
        .trim()
        .toLowerCase();
};

const normalizePhone = (phone) => {
    return String(phone || "")
        .trim();
};

const escapeRegex = (value) => {
    return String(value).replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );
};

// =====================================================
// CUSTOMER REGISTER
// =====================================================

const registerCustomer = async (req, res) => {
    try {
        const {
            name,
            email,
            phone,
            password,
            city,
            area,
            latitude,
            longitude,
        } = req.body;

        // Customers never type city/area: location is auto-detected
        // from GPS at booking time. city/area are optional here.
        if (
            !name ||
            !email ||
            !phone ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Please fill all required fields",
            });
        }

        const normalizedEmail =
            normalizeEmail(email);

        const normalizedPhone =
            normalizePhone(phone);
        if (!isEmail(normalizedEmail) || !isPhone(normalizedPhone)) {
            return res.status(400).json({ success: false, message: "Valid email and phone number are required" });
        }
        const pwError = passwordError(password);
        if (pwError) return res.status(400).json({ success: false, message: pwError });
        if ((latitude !== undefined && latitude !== null && latitude !== "") || (longitude !== undefined && longitude !== null && longitude !== "")) {
            if (!validCoordinates(latitude, longitude)) return res.status(400).json({ success: false, message: "Invalid location coordinates" });
        }

        const existingUser =
            await User.findOne({
                $or: [
                    {
                        email: {
                            $regex: `^${escapeRegex(
                                normalizedEmail
                            )}$`,
                            $options: "i",
                        },
                    },
                    {
                        phone: normalizedPhone,
                    },
                ],
            });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message:
                    "Email or phone number is already registered",
            });
        }

        const hashedPassword =
            await bcrypt.hash(
                password,
                10
            );

        const user =
            await User.create({
                name: name.trim(),
                email: normalizedEmail,
                phone: normalizedPhone,
                password: hashedPassword,
                city: String(city || "").trim(),
                area: String(area || "").trim(),
                location: {
                    latitude:
                        latitude !== undefined &&
                        latitude !== null &&
                        latitude !== ""
                            ? Number(latitude)
                            : null,

                    longitude:
                        longitude !== undefined &&
                        longitude !== null &&
                        longitude !== ""
                            ? Number(longitude)
                            : null,
                },
            });

        const token =
            generateToken(user._id, "customer", user.tokenVersion || 0);

        return res.status(201).json({
            success: true,
            message:
                "Customer registered successfully",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                city: user.city,
                area: user.area,
                location: user.location,
                role: user.role,
            },
        });
    } catch (error) {
        console.error(
            "Customer registration error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Server error while registering customer",
        });
    }
};

// =====================================================
// WORKER REGISTER
// =====================================================

const registerWorker = async (req, res) => {
    try {
        const {
            name,
            email,
            phone,
            password,
            city,
            area,
            skills,
            experience,
            latitude,
            longitude,
        } = req.body;

        if (
            !name ||
            !email ||
            !phone ||
            !password ||
            !city ||
            !area ||
            !skills
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Please fill all required fields",
            });
        }

        const normalizedEmail =
            normalizeEmail(email);

        const normalizedPhone =
            normalizePhone(phone);
        if (!isEmail(normalizedEmail) || !isPhone(normalizedPhone)) {
            return res.status(400).json({ success: false, message: "Valid email and phone number are required" });
        }
        const pwError = passwordError(password);
        if (pwError) return res.status(400).json({ success: false, message: pwError });
        if ((latitude !== undefined && latitude !== null && latitude !== "") || (longitude !== undefined && longitude !== null && longitude !== "")) {
            if (!validCoordinates(latitude, longitude)) return res.status(400).json({ success: false, message: "Invalid location coordinates" });
        }

        const existingWorker =
            await Worker.findOne({
                $or: [
                    {
                        email: {
                            $regex: `^${escapeRegex(
                                normalizedEmail
                            )}$`,
                            $options: "i",
                        },
                    },
                    {
                        phone: normalizedPhone,
                    },
                ],
            });

        if (existingWorker) {
            return res.status(409).json({
                success: false,
                message:
                    "Email or phone number is already registered",
            });
        }

        const workerSkills =
            Array.isArray(skills)
                ? skills
                      .map((skill) =>
                          String(skill).trim()
                      )
                      .filter(Boolean)
                : String(skills || "")
                      .split(",")
                      .map((skill) =>
                          skill.trim()
                      )
                      .filter(Boolean);

        if (workerSkills.length === 0) {
            return res.status(400).json({
                success: false,
                message:
                    "At least one skill is required",
            });
        }

        const hashedPassword =
            await bcrypt.hash(
                password,
                10
            );

        const worker =
            await Worker.create({
                name: name.trim(),
                email: normalizedEmail,
                phone: normalizedPhone,
                password: hashedPassword,
                city: city.trim(),
                area: area.trim(),
                skills: workerSkills,
                experience:
                    experience !== undefined &&
                    experience !== null &&
                    experience !== ""
                        ? Number(experience)
                        : 0,

                location: {
                    latitude:
                        latitude !== undefined &&
                        latitude !== null &&
                        latitude !== ""
                            ? Number(latitude)
                            : null,

                    longitude:
                        longitude !== undefined &&
                        longitude !== null &&
                        longitude !== ""
                            ? Number(longitude)
                            : null,
                },
            });

        const token =
            generateToken(worker._id, "worker", worker.tokenVersion || 0);

        return res.status(201).json({
            success: true,
            message:
                "Worker registered successfully",
            token,
            worker: {
                id: worker._id,
                name: worker.name,
                email: worker.email,
                phone: worker.phone,
                city: worker.city,
                area: worker.area,
                skills: worker.skills,
                experience: worker.experience,
                location: worker.location,
                isAvailable:
                    worker.isAvailable,
                verificationStatus:
                    worker.verificationStatus || "pending",
                role: "worker",
            },
        });
    } catch (error) {
        console.error(
            "Worker registration error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Server error while registering worker",
        });
    }
};

// =====================================================
// CUSTOMER LOGIN
// =====================================================

const loginCustomer = async (req, res) => {
    try {
        const { email, password } =
            req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message:
                    "Email and password are required",
            });
        }

        const normalizedEmail =
            normalizeEmail(email);

        const user =
            await User.findOne({
                email: {
                    $regex: `^${escapeRegex(
                        normalizedEmail
                    )}$`,
                    $options: "i",
                },
            });

        if (!user) {
            return res.status(401).json({
                success: false,
                message:
                    "Invalid email or password",
            });
        }

        if (user.isBlocked) {
            return res.status(403).json({
                success: false,
                message:
                    "This customer account has been blocked",
            });
        }

        const passwordMatch =
            await bcrypt.compare(
                password,
                user.password
            );

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message:
                    "Invalid email or password",
            });
        }

        const token =
            generateToken(user._id, "customer", user.tokenVersion || 0);

        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                city: user.city,
                area: user.area,
                location: user.location,
                role: user.role,
            },
        });
    } catch (error) {
        console.error(
            "Customer login error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Server error while logging in",
        });
    }
};

// =====================================================
// WORKER LOGIN
// =====================================================

const loginWorker = async (req, res) => {
    try {
        const { email, password } =
            req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message:
                    "Email and password are required",
            });
        }

        const normalizedEmail =
            normalizeEmail(email);

        const worker =
            await Worker.findOne({
                email: {
                    $regex: `^${escapeRegex(
                        normalizedEmail
                    )}$`,
                    $options: "i",
                },
            });

        if (!worker) {
            return res.status(401).json({
                success: false,
                message:
                    "Invalid email or password",
            });
        }

        if (worker.isBlocked) {
            return res.status(403).json({
                success: false,
                message:
                    "This worker account has been blocked",
            });
        }

        const passwordMatch =
            await bcrypt.compare(
                password,
                worker.password
            );

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message:
                    "Invalid email or password",
            });
        }

        const token =
            generateToken(worker._id, "worker", worker.tokenVersion || 0);

        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            worker: {
                id: worker._id,
                name: worker.name,
                email: worker.email,
                phone: worker.phone,
                city: worker.city,
                area: worker.area,
                skills: worker.skills,
                experience:
                    worker.experience,
                location:
                    worker.location,
                isAvailable:
                    worker.isAvailable,
                verificationStatus:
                    worker.verificationStatus || "pending",
                role: "worker",
            },
        });
    } catch (error) {
        console.error(
            "Worker login error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Server error while logging in",
        });
    }
};

// =====================================================
// ADMIN LOGIN
// =====================================================

const loginAdmin = async (req, res) => {
    try {
        const { email, password } =
            req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message:
                    "Email and password are required",
            });
        }

        const normalizedEmail =
            normalizeEmail(email);

        const admin =
            await Admin.findOne({
                email: {
                    $regex: `^${escapeRegex(
                        normalizedEmail
                    )}$`,
                    $options: "i",
                },
            });

        // #region agent log
        debugLog(
            "authController.js:loginAdmin",
            "Admin login lookup",
            {
                found: Boolean(admin),
                emailLength: normalizedEmail.length,
            },
            "A"
        );
        // #endregion

        if (!admin) {
            return res.status(401).json({
                success: false,
                message:
                    "Invalid email or password",
            });
        }

        const passwordMatch =
            await bcrypt.compare(
                password,
                admin.password
            );

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message:
                    "Invalid email or password",
            });
        }

        const token =
            generateToken(admin._id, "admin", admin.tokenVersion || 0);

        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: admin._id,
                name: admin.name,
                email: admin.email,
                role: "admin",
            },
        });
    } catch (error) {
        console.error(
            "Admin login error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Server error while logging in",
        });
    }
};


const accountModelForRole = (role) => role === "customer" ? User : role === "worker" ? Worker : role === "admin" ? Admin : null;

const forgotPassword = async (req, res) => {
    try {
        const role = cleanString(req.body?.role, 20).toLowerCase();
        const email = normalizeEmail(req.body?.email);
        const Model = accountModelForRole(role);
        if (!Model || !isEmail(email)) {
            return res.status(400).json({ success: false, message: "Valid role and email are required" });
        }
        const account = await Model.findOne({ email }).select("+passwordResetTokenHash +passwordResetExpiresAt");
        if (account && !account.isBlocked) {
            const token = crypto.randomBytes(32).toString("hex");
            account.passwordResetTokenHash = crypto.createHash("sha256").update(token).digest("hex");
            account.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
            await account.save();
            const base = String(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
            await sendPasswordResetEmail({ to: email, role, token, resetUrl: `${base}/reset-password?role=${role}&token=${token}` });
        }
        // Same response whether or not the account exists (no enumeration),
        // and the token is never included in the HTTP response.
        return res.status(200).json({ success: true, message: "If this email is registered, a password reset link has been sent" });
    } catch (error) {
        console.error("Forgot password error:", error);
        return res.status(500).json({ success: false, message: "Unable to process password reset request" });
    }
};

const resetPassword = async (req, res) => {
    try {
        const role = cleanString(req.body?.role, 20).toLowerCase();
        const token = String(req.body?.token || "");
        const password = req.body?.password;
        const Model = accountModelForRole(role);
        if (!Model || !token) return res.status(400).json({ success: false, message: "Reset role and token are required" });
        const pwError = passwordError(password);
        if (pwError) return res.status(400).json({ success: false, message: pwError });
        const hash = crypto.createHash("sha256").update(token).digest("hex");
        const account = await Model.findOne({
            passwordResetTokenHash: hash,
            passwordResetExpiresAt: { $gt: new Date() },
        }).select("+passwordResetTokenHash +passwordResetExpiresAt");
        if (!account) return res.status(400).json({ success: false, message: "Password reset link is invalid or expired" });
        account.password = await bcrypt.hash(password, 10);
        account.passwordResetTokenHash = null;
        account.passwordResetExpiresAt = null;
        account.passwordChangedAt = new Date();
        account.tokenVersion = Number(account.tokenVersion || 0) + 1;
        await account.save();
        return res.status(200).json({ success: true, message: "Password reset successful. Please login again" });
    } catch (error) {
        console.error("Reset password error:", error);
        return res.status(500).json({ success: false, message: "Unable to reset password" });
    }
};

module.exports = {
    registerCustomer,
    registerWorker,
    loginCustomer,
    loginWorker,
    loginAdmin,
    forgotPassword,
    resetPassword,
};