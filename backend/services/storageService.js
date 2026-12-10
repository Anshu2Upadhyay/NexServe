const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/**
 * Storage abstraction. Sprint 3 uses private local disk. A future
 * Cloudinary/Supabase adapter can implement save/read/remove with the
 * same opaque storageKey contract; callers never receive a public URL.
 */
const rootDir = () => path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads"));
const safeKey = (key) => {
    const clean = String(key || "").replace(/\\/g, "/");
    if (!clean || clean.includes("..") || path.isAbsolute(clean)) throw new Error("Invalid storage key");
    return clean;
};
const saveBuffer = async ({ buffer, extension }) => {
    const ext = String(extension || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const key = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
    const full = path.join(rootDir(), safeKey(key));
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    await fs.promises.writeFile(full, buffer, { mode: 0o600 });
    return key;
};
const readBuffer = async (key) => fs.promises.readFile(path.join(rootDir(), safeKey(key)));
const remove = async (key) => {
    if (!key) return;
    await fs.promises.rm(path.join(rootDir(), safeKey(key)), { force: true });
};
module.exports = { saveBuffer, readBuffer, remove };
