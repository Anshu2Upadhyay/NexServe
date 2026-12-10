const mongoose = require("mongoose");
const serviceAreaSchema = new mongoose.Schema({
    key: { type: String, default: "default", unique: true },
    city: { type: String, required: true, trim: true },
    center: {
        latitude: { type: Number, required: true, min: -90, max: 90 },
        longitude: { type: Number, required: true, min: -180, max: 180 },
    },
    radiusKm: { type: Number, required: true, min: 1, max: 100 },
    isActive: { type: Boolean, default: true },
}, { timestamps: true });
module.exports = mongoose.model("ServiceArea", serviceAreaSchema);
