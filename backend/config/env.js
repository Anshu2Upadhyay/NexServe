const REQUIRED_ENV = ["MONGO_URI", "JWT_SECRET"];

const validateEnv = (env = process.env) => {
    const missing = REQUIRED_ENV.filter(
        (key) => !String(env[key] || "").trim()
    );

    if (missing.length > 0) {
        throw new Error(
            `Missing required environment variable(s): ${missing.join(", ")}. ` +
                "Copy backend/.env.example to backend/.env and fill them in."
        );
    }

    if (String(env.JWT_SECRET).trim().length < 16) {
        throw new Error(
            "JWT_SECRET is too short. Use a long random secret (16+ characters)."
        );
    }

    return true;
};

module.exports = { REQUIRED_ENV, validateEnv };
