const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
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
            unique: true,
            trim: true
        },

        password: {
            type: String,
            required: true,
            minlength: 6
        },

        // Auto-detected from GPS when available; never typed by the customer.
        city: {
            type: String,
            default: "",
            trim: true
        },

        area: {
            type: String,
            default: "",
            trim: true
        },

        location: {
            latitude: {
                type: Number,
                default: null
            },

            longitude: {
                type: Number,
                default: null
            }
        },

        profileImage: {
            type: String,
            default: ""
        },

        role: {
            type: String,
            default: "customer",
            enum: ["customer"]
        },

        isBlocked: {
            type: Boolean,
            default: false
        },

        rating: {
            type: Number,
            default: 0,
            min: 0,
            max: 5
        },
        tokenVersion: { type: Number, default: 0 },
        passwordChangedAt: { type: Date, default: null },
        passwordResetTokenHash: { type: String, default: null, select: false },
        passwordResetExpiresAt: { type: Date, default: null, select: false },
    },
    {
        timestamps: true
    }
);

userSchema.index({ city: 1, createdAt: -1 });

module.exports = mongoose.model("User", userSchema);