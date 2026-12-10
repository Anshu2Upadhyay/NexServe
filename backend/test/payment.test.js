/**
 * Phase 2 payment + ledger test (zero cost, in-memory Mongo).
 * Cash/UPI-direct only: no gateway. Covers bill math, two-sided
 * confirmation, dispute, settlement, refund/reversal, invoice,
 * worker earnings from ledger, visiting charge on late cancellation.
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "payment-test-secret-123456";
process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
process.env.NEXSERVE_COMMISSION_PERCENT = "10";
process.env.NEXSERVE_VISITING_CHARGE = "100";

let mongod, server, base, custToken, workToken, adminToken, customer, worker;
const step = (n) => console.log(`  ✓ ${n}`);
async function call(method, p, { token, body } = {}) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const tokenFor = (id, role) => jwt.sign({ id: String(id), role, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });

async function makeJob(overrides = {}) {
  const Job = require("../models/Job");
  return Job.create({
    customer: customer._id,
    title: "Plumbing service",
    description: "Pipe repair",
    category: "Plumbing",
    requiredSkill: "Plumber",
    city: "Gorakhpur",
    area: "Civil Lines",
    location: { latitude: 26.7606, longitude: 83.3732 },
    bookingType: "instant",
    assignedWorker: worker._id,
    status: "completed",
    finalPrice: 450,
    commissionPercent: 10,
    commissionAmount: 45,
    workerEarningAmount: 405,
    platformFee: 45,
    invoiceNumber: `NS-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
    paymentStatus: "pending",
    ...overrides,
  });
}

before(async () => {
  mongod = await MongoMemoryServer.create(
    process.env.MONGOD_PATH ? { binary: { systemBinary: process.env.MONGOD_PATH } } : undefined
  );
  process.env.MONGO_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  const User = require("../models/User");
  const Worker = require("../models/Worker");
  const Admin = require("../models/Admin");
  const hash = await bcrypt.hash("pass-12345", 10);
  customer = await User.create({ name: "Cust", email: "cust@pay.local", phone: "9000000021", password: hash, city: "Gorakhpur", area: "Civil Lines" });
  worker = await Worker.create({
    name: "Work", email: "work@pay.local", phone: "9000000022", password: hash,
    city: "Gorakhpur", area: "Civil Lines", skills: ["Plumber"],
    verificationStatus: "approved", upiId: "testworker@okbank",
    location: { latitude: 26.761, longitude: 83.374, updatedAt: new Date() },
  });
  const admin = await Admin.create({ name: "Admin", email: "admin@pay.local", password: hash, role: "admin" });
  custToken = tokenFor(customer._id, "customer");
  workToken = tokenFor(worker._id, "worker");
  adminToken = tokenFor(admin._id, "admin");
  const app = require("../app");
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await mongod?.stop(); });

test("ledger math and config", () => {
  const { calculateBill, paymentConfig } = require("../config/payment");
  assert.equal(paymentConfig().commissionPercent, 10);
  assert.equal(paymentConfig().visitingCharge, 100);
  assert.deepEqual(calculateBill(450), {
    serviceCharge: 450, totalAmount: 450, grossAmount: 450,
    commissionPercent: 10, commissionAmount: 45, workerAmount: 405,
  });
  assert.equal(calculateBill(333).commissionAmount, 33.3);
  step("bill math: ₹450 -> commission ₹45, worker ₹405");
});

test("UPI payment needs worker confirmation, then earnings + settlement", async () => {
  const job = await makeJob();
  let r = await call("PATCH", `/api/jobs/${job._id}/payment`, { token: custToken, body: { paymentMethod: "card" } });
  assert.equal(r.status, 400);
  step("card/gateway method rejected");

  r = await call("PATCH", `/api/jobs/${job._id}/payment`, { token: custToken, body: { paymentMethod: "upi" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.payment.status, "pending");
  assert.equal(r.data.bill.workerAmount, 405);
  r = await call("GET", `/api/jobs/${job._id}`, { token: custToken });
  assert.equal(r.data.job.paymentStatus, "awaiting_worker_confirmation");
  assert.equal(r.data.job.assignedWorker.upiId, "testworker@okbank");
  step("customer marked UPI paid, not yet paid in system");

  // Rating blocked until worker confirms
  r = await call("PATCH", `/api/jobs/${job._id}/rate`, { token: custToken, body: { rating: 5 } });
  assert.equal(r.status, 400);
  step("rating blocked before payment confirmation");

  r = await call("PATCH", `/api/jobs/${job._id}/payment/confirm`, { token: workToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.payment.status, "paid");
  step("worker confirmed receipt -> paid");

  r = await call("GET", `/api/jobs/${job._id}/invoice`, { token: custToken });
  assert.equal(r.status, 200);
  assert.equal(r.data.invoice.totalAmount, 450);
  assert.equal(r.data.invoice.commissionAmount, 45);
  assert.equal(r.data.invoice.ledger.length, 1);
  step("invoice data correct");

  r = await call("GET", "/api/workers/earnings", { token: workToken });
  assert.equal(r.data.totalEarnings, 405);
  assert.equal(r.data.todayEarnings, 405);
  assert.equal(r.data.pendingSettlement, 45);
  step("worker earnings from ledger, commission pending settlement");

  r = await call("GET", "/api/admin/finance", { token: adminToken });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.summary.totalRevenue, 450);
  assert.equal(r.data.summary.commissionEarned, 45);
  assert.equal(r.data.summary.pendingSettlement, 45);
  const entryId = r.data.ledger[0].id;
  r = await call("PATCH", `/api/admin/finance/ledger/${entryId}/settle`, { token: adminToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call("GET", "/api/admin/finance", { token: adminToken });
  assert.equal(r.data.summary.pendingSettlement, 0);
  assert.equal(r.data.summary.commissionSettled, 45);
  step("admin finance + manual settlement");
});

test("dispute, repay, refund reversal and immutability", async () => {
  const job = await makeJob();
  let r = await call("PATCH", `/api/jobs/${job._id}/payment`, { token: custToken, body: { paymentMethod: "cash" } });
  assert.equal(r.status, 200);
  r = await call("PATCH", `/api/jobs/${job._id}/payment/dispute`, { token: workToken, body: { reason: "Cash not received" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call("GET", "/api/admin/finance", { token: adminToken });
  assert.equal(r.data.summary.disputedCount, 1);
  assert.equal(r.data.disputes[0].disputeReason, "Cash not received");
  step("dispute visible to admin, job not paid");

  // Customer pays again -> disputed entry reversed, fresh entry created
  r = await call("PATCH", `/api/jobs/${job._id}/payment`, { token: custToken, body: { paymentMethod: "cash" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call("PATCH", `/api/jobs/${job._id}/payment/confirm`, { token: workToken, body: {} });
  assert.equal(r.status, 200);
  const LedgerEntry = require("../models/LedgerEntry");
  const entries = await LedgerEntry.find({ job: job._id }).sort({ createdAt: 1 });
  assert.ok(entries.some((e) => e.type === "reversal"));
  assert.ok(entries.some((e) => e.status === "reversed"));
  step("repay after dispute creates reversal, amounts untouched");

  const paid = entries.find((e) => e.status === "paid");
  paid.grossAmount = 1;
  await assert.rejects(() => paid.save(), /immutable/);
  step("ledger amounts immutable");

  r = await call("PATCH", `/api/admin/finance/ledger/${paid._id}/refund`, { token: adminToken, body: { note: "Manual cash refund" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.entry.type, "refund");
  const Job = require("../models/Job");
  const fresh = await Job.findById(job._id);
  assert.equal(fresh.paymentStatus, "refunded");
  step("manual refund recorded as new entry");
});

test("visiting charge only after worker arrival", async () => {
  const early = await makeJob({ status: "accepted", finalPrice: 0, arrivedAt: null });
  let r = await call("PATCH", `/api/jobs/${early._id}/cancel`, { token: custToken, body: { reason: "Changed mind" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.job.visitingCharge, 0);
  step("cancel before arrival is free");

  const late = await makeJob({ status: "arrived", finalPrice: 0, arrivedAt: new Date() });
  r = await call("PATCH", `/api/jobs/${late._id}/cancel`, { token: custToken, body: { reason: "No longer needed" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.job.visitingCharge, 100);
  const LedgerEntry = require("../models/LedgerEntry");
  const entry = await LedgerEntry.findOne({ job: late._id, type: "visiting_charge" });
  assert.ok(entry);
  assert.equal(entry.grossAmount, 100);
  step("visiting charge recorded in ledger after arrival");
});
