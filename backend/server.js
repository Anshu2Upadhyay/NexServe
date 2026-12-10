require("dotenv").config();

const bcrypt = require("bcryptjs");

const http = require("http");

const app = require("./app");
const { initSocket } = require("./realtime/socket");
const connectDB = require("./config/db");
const { validateEnv } = require("./config/env");
const Admin = require("./models/Admin");
const Category = require("./models/Category");
const { DEFAULT_CATEGORIES } = require("./utils/skillMap");

const PORT = process.env.PORT || 5000;

const seedV1Defaults = async () => {
    const adminEmail = String(
        process.env.ADMIN_EMAIL || "admin@nexserve.local"
    )
        .trim()
        .toLowerCase();

    const adminPassword = process.env.ADMIN_PASSWORD;

    const existingAdmin = await Admin.findOne({ email: adminEmail });

    if (!existingAdmin && !adminPassword) {
        console.warn(
            "ADMIN_PASSWORD not set: skipping admin seed. " +
                "Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first admin."
        );
    }

    if (!existingAdmin && adminPassword) {
        const hashedPassword = await bcrypt.hash(adminPassword, 10);

        await Admin.create({
            name: "NexServe Admin",
            email: adminEmail,
            password: hashedPassword,
            role: "admin",
        });

        console.log(`V1 admin seeded: ${adminEmail}`);
    }

    const categoryCount = await Category.countDocuments();

    if (categoryCount === 0) {
        await Category.insertMany(DEFAULT_CATEGORIES);
        console.log("V1 service categories seeded");
    }
};

const startServer = async () => {
    try {
        validateEnv();
        await connectDB();
        await seedV1Defaults();

        const httpServer = http.createServer(app);
        initSocket(httpServer);

        httpServer.listen(PORT, () => {
            console.log(
                `NexServe server is running on port ${PORT} (API + realtime)`
            );
        });
    } catch (error) {
        console.error(
            "Server startup failed:",
            error
        );
        process.exit(1);
    }
};

startServer();
