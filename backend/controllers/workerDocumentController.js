const multer = require("multer");
const Worker = require("../models/Worker");
const storage = require("../services/storageService");

const TYPES = {
    "profile-photo": { field: "profilePhoto", label: "Profile photo", pdf: false },
    "identity-document": { field: "identityDocument", label: "Identity document", pdf: true },
};
const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (!MIME_EXT[file.mimetype]) return cb(Object.assign(new Error("Only JPG, PNG, WebP or PDF files are allowed"), { status: 400 }));
        return cb(null, true);
    },
}).single("file");

const detectMime = (buf) => {
    if (!buf || buf.length < 12) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
    if (buf.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) return "image/png";
    if (buf.subarray(0,4).toString() === "RIFF" && buf.subarray(8,12).toString() === "WEBP") return "image/webp";
    if (buf.subarray(0,4).toString() === "%PDF") return "application/pdf";
    return null;
};

const safeMeta = (doc) => doc?.uploadedAt ? {
    uploaded: true, mimeType: doc.mimeType, size: doc.size, uploadedAt: doc.uploadedAt,
} : { uploaded: false };

const uploadWorkerDocument = (req, res) => {
    upload(req, res, async (err) => {
        try {
            if (err) return res.status(err.status || 400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "File must be 5 MB or smaller" : err.message });
            const config = TYPES[req.params.type];
            if (!config) return res.status(400).json({ success: false, message: "Unknown document type" });
            if (!req.file) return res.status(400).json({ success: false, message: "Please choose a file" });
            const detected = detectMime(req.file.buffer);
            if (!detected || detected !== req.file.mimetype || (!config.pdf && detected === "application/pdf")) {
                return res.status(400).json({ success: false, message: config.pdf ? "Upload a valid JPG, PNG, WebP or PDF file" : "Profile photo must be a valid JPG, PNG or WebP image" });
            }
            const worker = await Worker.findById(req.user.id).select(`+${config.field}.storageKey`);
            if (!worker) return res.status(404).json({ success: false, message: "Worker not found" });
            const oldKey = worker[config.field]?.storageKey;
            const key = await storage.saveBuffer({ buffer: req.file.buffer, extension: MIME_EXT[detected] });
            worker[config.field] = { storageKey: key, mimeType: detected, size: req.file.size, uploadedAt: new Date() };
            // New/changed identity evidence needs a fresh admin review.
            if (config.field === "identityDocument" && worker.verificationStatus === "approved") {
                worker.verificationStatus = "pending";
                worker.isAvailable = false;
            }
            await worker.save();
            if (oldKey && oldKey !== key) await storage.remove(oldKey).catch(() => {});
            return res.status(200).json({ success: true, message: `${config.label} uploaded`, document: safeMeta(worker[config.field]), verificationStatus: worker.verificationStatus });
        } catch (error) {
            console.error("Document upload error:", error);
            return res.status(500).json({ success: false, message: "Unable to upload document" });
        }
    });
};

const sendDocument = async (res, worker, type) => {
    const config = TYPES[type];
    if (!config) return res.status(400).json({ success: false, message: "Unknown document type" });
    const doc = worker?.[config.field];
    if (!doc?.storageKey) return res.status(404).json({ success: false, message: "Document not uploaded" });
    const buffer = await storage.readBuffer(doc.storageKey);
    res.setHeader("Content-Type", doc.mimeType || "application/octet-stream");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Disposition", `inline; filename="${type}.${MIME_EXT[doc.mimeType] || "bin"}"`);
    return res.send(buffer);
};

const getMyWorkerDocument = async (req, res) => {
    try {
        const config = TYPES[req.params.type];
        if (!config) return res.status(400).json({ success: false, message: "Unknown document type" });
        const worker = await Worker.findById(req.user.id).select(`+${config.field}.storageKey`);
        return await sendDocument(res, worker, req.params.type);
    } catch { return res.status(500).json({ success: false, message: "Unable to load document" }); }
};

const getAdminWorkerDocument = async (req, res) => {
    try {
        const config = TYPES[req.params.type];
        if (!config) return res.status(400).json({ success: false, message: "Unknown document type" });
        const worker = await Worker.findById(req.params.id).select(`+${config.field}.storageKey`);
        if (!worker) return res.status(404).json({ success: false, message: "Worker not found" });
        return await sendDocument(res, worker, req.params.type);
    } catch { return res.status(500).json({ success: false, message: "Unable to load document" }); }
};

module.exports = { uploadWorkerDocument, getMyWorkerDocument, getAdminWorkerDocument, safeMeta };
