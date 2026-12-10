const mongoose = require("mongoose");

const locationSchema = new mongoose.Schema(
    {
        latitude: {
            type: Number,
            min: -90,
            max: 90,
            default: null
        },

        longitude: {
            type: Number,
            min: -180,
            max: 180,
            default: null
        },

        updatedAt: {
            type: Date,
            default: null
        }
    },
    {
        _id: false
    }
);

const workerSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        phone: {
            type: String,
            required: true,
            trim: true
        },

        password: {
            type: String,
            required: true
        },

        /*
         * IMPORTANT:
         * city = registered district.
         *
         * District can be changed ONLY ONCE.
         * After first district change:
         * districtChangeUsed = true
         */
        city: {
            type: String,
            required: true,
            trim: true
        },

        districtChangeUsed: {
            type: Boolean,
            default: false
        },

        /*
         * Area/address is freely editable.
         */
        area: {
            type: String,
            required: true,
            trim: true
        },

        skills: {
            type: [String],
            default: []
        },

        experience: {
            type: Number,
            default: 0,
            min: 0
        },

        /*
         * Current GPS location.
         *
         * This is NOT used to change district.
         * It is only used for actual distance matching.
         */
        location: {
            type: locationSchema,
            default: () => ({
                latitude: null,
                longitude: null,
                updatedAt: null
            })
        },

        role: {
            type: String,
            default: "worker",
            enum: ["worker"]
        },

        isBlocked: {
            type: Boolean,
            default: false
        },

        isAvailable: {
            type: Boolean,
            default: false
        },

        // Admin verification gate. New workers start "pending" and only
        // "approved" workers receive dispatch / can accept jobs.
        // NOTE (migration): workers created before this field existed have
        // no value in MongoDB; Mongoose applies the default on read, so they
        // become "pending" and stop receiving jobs until an admin approves
        // them. See docs/WORKER-VERIFICATION-MIGRATION.md.
        verificationStatus: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            default: "pending",
            index: true
        },

        verificationReviewedAt: {
            type: Date,
            default: null
        },

        rating: {
            type: Number,
            default: 0,
            min: 0,
            max: 5
        },

        acceptedJobs: {
            type: Number,
            default: 0,
            min: 0
        },

        completedJobs: {
            type: Number,
            default: 0,
            min: 0
        },
        profilePhoto: {
            storageKey: { type: String, default: null, select: false },
            mimeType: { type: String, default: null },
            size: { type: Number, default: null },
            uploadedAt: { type: Date, default: null }
        },
        identityDocument: {
            storageKey: { type: String, default: null, select: false },
            mimeType: { type: String, default: null },
            size: { type: Number, default: null },
            uploadedAt: { type: Date, default: null }
        },
        // Optional: shown to the assigned customer only at payment time
        // so they can pay the worker directly by UPI. No card data is stored.
        upiId: { type: String, default: "", trim: true, lowercase: true },
        tokenVersion: { type: Number, default: 0 },
        passwordChangedAt: { type: Date, default: null },
        passwordResetTokenHash: { type: String, default: null, select: false },
        passwordResetExpiresAt: { type: Date, default: null, select: false },
    },
    {
        timestamps: true
    }
);

workerSchema.index({ isAvailable: 1, verificationStatus: 1, skills: 1, city: 1 });
workerSchema.index({ verificationStatus: 1, createdAt: -1 });
workerSchema.index({ city: 1, skills: 1 });

module.exports =
    mongoose.model("Worker", workerSchema);