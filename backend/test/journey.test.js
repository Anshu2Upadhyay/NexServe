/**
 * Full user-journey test against an in-memory MongoDB (zero cost, no external
 * services). Run: npm test
 * Covers: health, env validation, customer register/login, worker
 * register/login, verification gate, admin approve, job create -> dispatch ->
 * accept -> on-the-way -> arrived -> OTP -> final price -> payment ->
 * complete -> rate, notifications, admin dashboard/users/jobs/reports.
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "test-secret-at-least-16-chars";
process.env.AI_SERVICE_URL = "http://127.0.0.1:9"; // unreachable -> fallback path

const { validateEnv } = require("../config/env");

let mongod;
let server;
let base;
const step = (name) => console.log(`  ✓ ${name}`);

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

before(async () => {
  if (process.env.TEST_MONGO_URI) {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
  } else {
    mongod = await MongoMemoryServer.create(
      process.env.MONGOD_PATH
        ? { binary: { systemBinary: process.env.MONGOD_PATH } }
        : undefined
    );
    process.env.MONGO_URI = mongod.getUri();
  }
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  const Admin = require("../models/Admin");
  await Admin.create({
    name: "Test Admin",
    email: "admin@test.local",
    password: await bcrypt.hash("admin-pass-123", 10),
    role: "admin",
  });
  const app = require("../app");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongod?.stop();
});

test("env validation rejects missing secrets", () => {
  assert.throws(() => validateEnv({}), /MONGO_URI/);
  assert.throws(() => validateEnv({ MONGO_URI: "x", JWT_SECRET: "short" }), /too short/);
  assert.equal(validateEnv({ MONGO_URI: "x", JWT_SECRET: "a".repeat(20) }), true);
  step("env validation");
});

test("full customer -> worker -> admin journey", async () => {
  // Health
  let r = await call("GET", "/health");
  assert.equal(r.status, 200);
  assert.equal(r.data.status, "ok");
  step("GET /health");

  // Customer register + login
  const cust = {
    name: "Test Customer", email: "cust@test.local", phone: "9000000001",
    password: "cust-pass-123", city: "Gorakhpur", area: "Civil Lines",
    latitude: 26.7606, longitude: 83.3732,
  };
  r = await call("POST", "/api/auth/customer/register", { body: cust });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  step("customer register");
  r = await call("POST", "/api/auth/customer/login", { body: { email: cust.email, password: cust.password } });
  assert.equal(r.status, 200);
  const custToken = r.data.token;
  assert.ok(custToken);
  step("customer login");

  // Worker register + login (starts pending)
  const work = {
    name: "Test Worker", email: "work@test.local", phone: "9000000002",
    password: "work-pass-123", city: "Gorakhpur", area: "Civil Lines",
    skills: ["Plumber"], experience: 3, latitude: 26.761, longitude: 83.374,
  };
  r = await call("POST", "/api/auth/worker/register", { body: work });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.worker.verificationStatus, "pending");
  const workerId = r.data.worker.id;
  step("worker register (pending verification)");
  r = await call("POST", "/api/auth/worker/login", { body: { email: work.email, password: work.password } });
  assert.equal(r.status, 200);
  const workToken = r.data.token;
  step("worker login");

  // Worker sets location + availability
  r = await call("PATCH", "/api/workers/location", { token: workToken, body: { latitude: 26.761, longitude: 83.374 } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call("PATCH", "/api/workers/availability", { token: workToken, body: { isAvailable: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  step("worker location + online");

  // Pending worker sees no jobs
  r = await call("GET", "/api/jobs/available", { token: workToken });
  assert.equal(r.status, 200);
  assert.equal(r.data.count, 0);
  assert.match(r.data.message, /verification/i);
  step("pending worker blocked from jobs");

  // Admin login + approve worker
  r = await call("POST", "/api/auth/admin/login", { body: { email: "admin@test.local", password: "admin-pass-123" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const adminToken = r.data.token;
  step("admin login");
  r = await call("GET", "/api/admin/worker-verifications?status=pending", { token: adminToken });
  assert.equal(r.status, 200);
  assert.equal(r.data.workers.length, 1);
  r = await call("PATCH", `/api/admin/worker-verifications/${workerId}`, { token: adminToken, body: { status: "approved" } });
  assert.equal(r.status, 200);
  assert.equal(r.data.worker.verificationStatus, "approved");
  step("admin approves worker");

  // Customer creates job (dispatch should find approved worker)
  r = await call("POST", "/api/jobs", {
    token: custToken,
    body: {
      title: "Bathroom pipe repair",
      description: "Bathroom pipe is leaking and needs repair",
      category: "Plumbing", requiredSkill: "Plumber",
      city: "Gorakhpur", area: "Civil Lines", location: "12 Civil Lines",
      latitude: 26.7606, longitude: 83.3732, urgency: "normal", bookingType: "instant",
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const jobId = r.data.job._id;
  assert.equal(r.data.job.status, "searching");
  step("customer creates job -> dispatched (searching)");

  // Customer list + details
  r = await call("GET", "/api/jobs/my-jobs", { token: custToken });
  assert.equal(r.data.count, 1);
  r = await call("GET", `/api/jobs/${jobId}`, { token: custToken });
  assert.equal(r.status, 200);
  step("customer job list + details");

  // Worker sees + accepts
  r = await call("GET", "/api/jobs/available", { token: workToken });
  assert.equal(r.status, 200);
  assert.equal(r.data.count, 1, JSON.stringify(r.data));
  step("worker sees available job");
  r = await call("PATCH", `/api/jobs/${jobId}/accept`, { token: workToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  step("worker accepts job");

  // Worker travel flow (OTP is generated when worker starts travel)
  r = await call("PATCH", `/api/jobs/${jobId}/on-the-way`, { token: workToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  step("worker on-the-way");
  r = await call("GET", `/api/jobs/${jobId}`, { token: custToken });
  const otp = r.data.job.otp;
  assert.ok(otp, "OTP should be present after on-the-way");
  step("customer OTP visible");
  r = await call("PATCH", `/api/jobs/${jobId}/arrived`, { token: workToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  step("worker arrived");
  r = await call("PATCH", `/api/jobs/${jobId}/verify-otp`, { token: workToken, body: { otp: String(otp) } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  step("OTP verified, work started");

  // Final price -> complete -> customer pays cash -> worker confirms -> rate
  r = await call("PATCH", `/api/jobs/${jobId}/final-price`, { token: workToken, body: { finalPrice: 450 } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.bill.commissionAmount, 45);
  assert.equal(r.data.bill.workerAmount, 405);
  step("worker sets final price ₹450 (10% commission)");
  r = await call("PATCH", `/api/jobs/${jobId}/complete`, { token: workToken, body: { notes: "Pipe fixed" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.job.status, "completed");
  step("worker completes job");
  r = await call("PATCH", `/api/jobs/${jobId}/payment`, { token: custToken, body: { paymentMethod: "cash" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call("GET", `/api/jobs/${jobId}`, { token: custToken });
  assert.equal(r.data.job.paymentStatus, "awaiting_worker_confirmation");
  step("customer pays cash, awaiting worker confirmation");
  r = await call("PATCH", `/api/jobs/${jobId}/payment/confirm`, { token: workToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.payment.status, "paid");
  step("worker confirms payment receipt");
  r = await call("PATCH", `/api/jobs/${jobId}/rate`, { token: custToken, body: { rating: 5, review: "Bahut badhiya kaam" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  step("customer rates 5 stars");

  // Notifications both sides
  r = await call("GET", "/api/notifications", { token: custToken });
  assert.equal(r.status, 200);
  assert.ok(r.data.count >= 3, `customer notifications: ${r.data.count}`);
  const firstId = r.data.notifications[0]._id;
  r = await call("PATCH", `/api/notifications/${firstId}/read`, { token: custToken });
  assert.equal(r.status, 200);
  r = await call("GET", "/api/notifications", { token: workToken });
  assert.ok(r.data.count >= 1);
  step("notifications list + mark read");

  // Admin views
  for (const path of ["/api/admin/dashboard", "/api/admin/users", "/api/admin/jobs", "/api/admin/reports"]) {
    r = await call("GET", path, { token: adminToken });
    assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.data)}`);
  }
  step("admin dashboard/users/jobs/reports");

  // Auth guards
  r = await call("GET", "/api/admin/dashboard", { token: custToken });
  assert.equal(r.status, 403);
  r = await call("GET", "/api/jobs/my-jobs");
  assert.equal(r.status, 401);
  step("role guards (403/401)");
});
