// Zero-cost payment configuration. No gateway is configured in Phase 2:
// customers pay the worker directly by cash or UPI and NexServe records it.
// Owner can change these through environment variables without code changes.
const numberFromEnv = (name, fallback, min, max) => {
    const value = Number(process.env[name]);
    if (!Number.isFinite(value) || value < min || value > max) return fallback;
    return value;
};

const paymentConfig = () => ({
    commissionPercent: numberFromEnv("NEXSERVE_COMMISSION_PERCENT", 10, 0, 100),
    visitingCharge: numberFromEnv("NEXSERVE_VISITING_CHARGE", 0, 0, 100000),
});

const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

const calculateBill = (serviceCharge, config = paymentConfig()) => {
    const grossAmount = roundMoney(serviceCharge);
    const commissionPercent = config.commissionPercent;
    const commissionAmount = roundMoney(grossAmount * commissionPercent / 100);
    const workerAmount = roundMoney(grossAmount - commissionAmount);
    return {
        serviceCharge: grossAmount,
        totalAmount: grossAmount,
        grossAmount,
        commissionPercent,
        commissionAmount,
        workerAmount,
    };
};

module.exports = { paymentConfig, calculateBill, roundMoney };
