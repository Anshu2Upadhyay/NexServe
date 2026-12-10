const mongoose = require("mongoose");

const jobSchema = new mongoose.Schema(
    {
        // ==================================================
        // CUSTOMER
        // ==================================================

        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },


        // ==================================================
        // JOB DETAILS
        // ==================================================

        title: {
            type: String,
            required: true,
            trim: true
        },

        description: {
            type: String,
            required: true,
            trim: true
        },

        category: {
            type: String,
            required: true,
            trim: true
        },

        requiredSkill: {
            type: String,
            required: true,
            trim: true
        },

        difficulty: {
            type: String,
            enum: [
                "Easy",
                "Medium",
                "Hard"
            ],
            default: "Medium"
        },

        aiConfidence: {
            type: Number,
            default: null,
            min: 0,
            max: 1
        },

        aiSource: {
            type: String,
            default: ""
        },

        image: {
            type: String,
            default: ""
        },


        // ==================================================
        // LOCATION
        // ==================================================

        city: {
            type: String,
            required: true,
            trim: true
        },

        area: {
            type: String,
            required: true,
            trim: true
        },

        address: {
            type: String,
            default: "",
            trim: true
        },

        location: {
            latitude: {
                type: Number,
                required: true
            },

            longitude: {
                type: Number,
                required: true
            }
        },

        workerLiveLocation: {
            latitude: {
                type: Number,
                default: null
            },
            longitude: {
                type: Number,
                default: null
            },
            updatedAt: {
                type: Date,
                default: null
            }
        },

        liveTrackingActive: {
            type: Boolean,
            default: false
        },


        // ==================================================
        // JOB PREFERENCES
        // ==================================================

        urgency: {
            type: String,
            enum: [
                "normal",
                "urgent"
            ],
            default: "normal"
        },

        bookingType: {
            type: String,
            enum: [
                "instant",
                "quote"
            ],
            required: true
        },


        // ==================================================
        // PRICE
        // ==================================================

        estimatedMinPrice: {
            type: Number,
            default: 0,
            min: 0
        },

        estimatedMaxPrice: {
            type: Number,
            default: 0,
            min: 0
        },

        finalPrice: {
            type: Number,
            default: 0,
            min: 0
        },

        platformFee: {
            type: Number,
            default: 0,
            min: 0
        },

        discount: {
            type: Number,
            default: 0,
            min: 0
        },

        invoiceNumber: {
            type: String,
            default: null,
            trim: true
        },

        completionNotes: {
            type: String,
            default: "",
            trim: true
        },

        completionPhotos: {
            type: [String],
            default: []
        },


        // ==================================================
        // ASSIGNED WORKER
        // ==================================================

        assignedWorker: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Worker",
            default: null
        },

        workerQuote: {
            type: Number,
            default: null,
            min: 0
        },


        // ==================================================
        // OTP
        // ==================================================

        otp: {
            type: String,
            default: null
        },

        otpVerified: {
            type: Boolean,
            default: false
        },


        // ==================================================
        // PAYMENT (Phase 2: cash / UPI-direct, no gateway)
        // Customer pays the worker directly; NexServe records
        // the movement in the immutable ledger.
        // ==================================================

        paymentStatus: {
            type: String,
            enum: [
                "pending",
                "awaiting_worker_confirmation",
                "paid",
                "disputed",
                "refunded",
                "failed"
            ],
            default: "pending"
        },

        paymentMethod: {
            type: String,
            enum: ["cash", "upi", null],
            default: null
        },

        commissionPercent: { type: Number, default: null, min: 0, max: 100 },
        commissionAmount: { type: Number, default: 0, min: 0 },
        workerEarningAmount: { type: Number, default: 0, min: 0 },
        visitingCharge: { type: Number, default: 0, min: 0 },
        customerPaymentConfirmedAt: { type: Date, default: null },
        workerPaymentConfirmedAt: { type: Date, default: null },
        paymentDisputedAt: { type: Date, default: null },
        paymentDisputeReason: { type: String, default: null, trim: true },

        transactionId: {
            type: String,
            default: null,
            trim: true
        },

        paidAt: {
            type: Date,
            default: null
        },


        // ==================================================
        // RATING & REVIEW
        // ==================================================

        rating: {
            type: Number,
            min: 1,
            max: 5,
            default: null
        },

        review: {
            type: String,
            trim: true,
            default: null
        },

        ratedAt: {
            type: Date,
            default: null
        },

        customerRating: {
            type: Number,
            min: 1,
            max: 5,
            default: null
        },

        customerReview: {
            type: String,
            trim: true,
            default: null
        },

        customerRatedAt: {
            type: Date,
            default: null
        },


        // ==================================================
        // CANCELLATION
        // ==================================================

        cancellationReason: {
            type: String,
            trim: true,
            default: null
        },

        cancelledBy: {
            type: String,
            enum: [
                "customer",
                "worker",
                "system"
            ],
            default: null
        },

        cancelledAt: {
            type: Date,
            default: null
        },

        arrivedAt: {
            type: Date,
            default: null
        },

        startedAt: {
            type: Date,
            default: null
        },


        // ==================================================
        // JOB STATUS
        // ==================================================

        status: {
            type: String,
            enum: [
                "posted",
                "searching",
                "no_worker_found",
                "accepted",
                "on_the_way",
                "arrived",
                "otp_verified",
                "in_progress",
                "completed",
                "cancelled"
            ],
            default: "posted"
        }
    },

    {
        timestamps: true
    }
);


jobSchema.index({ customer: 1, createdAt: -1 });
jobSchema.index({ assignedWorker: 1, status: 1, updatedAt: -1 });
jobSchema.index({ status: 1, createdAt: -1 });
jobSchema.index({ city: 1, requiredSkill: 1, status: 1, createdAt: -1 });

// ======================================================
// MODEL
// ======================================================

module.exports = mongoose.model(
    "Job",
    jobSchema
);