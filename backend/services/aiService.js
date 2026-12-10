/**
 * Category prediction with confidence.
 * Primary: Flask/scikit-learn AI service (returns predict_proba
 * confidence). Fallback: transparent keyword rules so booking
 * never breaks when the AI service is down. Low confidence must
 * be confirmed by the customer instead of silently guessed.
 */
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const AI_REQUEST_TIMEOUT_MS = 5000;
const CONFIDENCE_THRESHOLD = Number(process.env.AI_CONFIDENCE_THRESHOLD || 0.6);

const KEYWORD_RULES = [
    { category: "Plumbing", requiredSkill: "Plumber", words: ["pipe", "leak", "tap", "drain", "toilet", "flush", "sink", "water tank", "plumb", "bathroom fitting"] },
    { category: "Electrical", requiredSkill: "Electrician", words: ["wire", "wiring", "switch", "fan", "light", "mcb", "fuse", "power", "electric", "inverter", "socket"] },
    { category: "AC & Appliance", requiredSkill: "AC Technician", words: ["ac ", "air conditioner", "fridge", "refrigerator", "washing machine", "geyser", "microwave", "appliance", "cooling"] },
    { category: "Carpentry", requiredSkill: "Carpenter", words: ["door", "wood", "furniture", "bed", "table", "chair", "wardrobe", "carpenter", "hinge"] },
    { category: "Painting", requiredSkill: "Painter", words: ["paint", "wall colour", "wall color", "putty", "whitewash", "texture"] },
    { category: "Cleaning", requiredSkill: "Cleaner", words: ["clean", "deep cleaning", "bathroom cleaning", "kitchen cleaning", "sofa cleaning", "dust"] },
    { category: "Vehicle Repair", requiredSkill: "Mechanic", words: ["car", "bike", "scooter", "vehicle", "tyre", "tire", "engine", "mechanic"] },
];

const keywordPrediction = (description) => {
    const text = ` ${String(description || "").toLowerCase()} `;
    const scored = KEYWORD_RULES.map((rule) => ({
        ...rule,
        score: rule.words.filter((word) => text.includes(word)).length,
    })).sort((a, b) => b.score - a.score);
    const best = scored[0];
    const second = scored[1];
    if (!best || best.score === 0) {
        return { category: "Other", requiredSkill: "General Worker", difficulty: "Medium", confidence: 0.2, source: "keyword-fallback" };
    }
    // One clear keyword is a weak signal; two or more, with a gap
    // over the runner-up, is treated as confident.
    let confidence = 0.45;
    if (best.score >= 2 && best.score > (second?.score || 0)) confidence = 0.85;
    else if (best.score >= 2) confidence = 0.55;
    else if ((second?.score || 0) === 0) confidence = 0.65;
    return {
        category: best.category,
        requiredSkill: best.requiredSkill,
        difficulty: "Medium",
        confidence,
        source: "keyword-fallback",
    };
};

const predictJobDetails = async (description) => {
    let timeout;
    try {
        const controller = new AbortController();
        timeout = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
        const response = await fetch(`${AI_SERVICE_URL}/predict`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ description }),
            signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.message || "AI prediction failed");
        const prediction = data.prediction || {};
        return {
            category: prediction.category || "Other",
            requiredSkill: prediction.requiredSkill || "General Worker",
            difficulty: prediction.difficulty || "Medium",
            confidence: Number.isFinite(Number(prediction.confidence)) ? Number(prediction.confidence) : 0.5,
            source: "ai-service",
        };
    } finally {
        clearTimeout(timeout);
    }
};

/** Never throws: AI service first, keyword fallback second. */
const predictWithFallback = async (description) => {
    try {
        return await predictJobDetails(description);
    } catch {
        return keywordPrediction(description);
    }
};

module.exports = { predictJobDetails, predictWithFallback, keywordPrediction, CONFIDENCE_THRESHOLD };
