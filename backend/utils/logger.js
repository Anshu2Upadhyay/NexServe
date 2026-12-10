const crypto = require("crypto");

const log = (level, message, meta = {}) => {
    if (process.env.NODE_ENV === "test" && level !== "error") return;
    const entry = {
        ts: new Date().toISOString(),
        level,
        service: "nexserve-api",
        message,
        ...meta,
    };
    const line = JSON.stringify(entry);
    if (level === "error") console.error(line);
    else console.log(line);
};

const requestLogger = (req, res, next) => {
    req.requestId = req.headers["x-request-id"] || crypto.randomUUID();
    res.setHeader("x-request-id", req.requestId);
    const started = Date.now();
    res.on("finish", () => {
        log(res.statusCode >= 500 ? "error" : "info", "request", {
            requestId: req.requestId,
            method: req.method,
            path: req.originalUrl?.split("?")[0],
            status: res.statusCode,
            durationMs: Date.now() - started,
            userId: req.user?.id || null,
            role: req.user?.role || null,
        });
    });
    next();
};

module.exports = { log, requestLogger };
