const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "sprint3-test-secret-123456";
process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nexserve-uploads-"));
process.env.SERVICE_AREA_CITY = "Gorakhpur";
process.env.SERVICE_AREA_LAT = "26.7606";
process.env.SERVICE_AREA_LNG = "83.3732";
process.env.SERVICE_AREA_RADIUS_KM = "15";

let mongod, server, base;
const step = (n) => console.log(`  ✓ ${n}`);
async function call(method, p, { token, body } = {}) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => ({})) };
}
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082", "hex");
async function upload(token, type, buffer, name, mime) {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mime }), name);
  const res = await fetch(`${base}/api/workers/documents/${type}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

before(async () => {
  mongod = await MongoMemoryServer.create(process.env.MONGOD_PATH ? { binary: { systemBinary: process.env.MONGOD_PATH } } : undefined);
  process.env.MONGO_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  const Admin = require("../models/Admin");
  await Admin.create({ name: "Admin", email: "admin@s3.local", password: await bcrypt.hash("admin-pass-123", 10), role: "admin" });
  const app = require("../app");
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await mongod?.stop(); });

test("sprint3 documents, reset, geofence, pagination, rate limit", async () => {
  let r = await call("GET", "/health");
  assert.equal(r.status, 200);
  assert.ok(r.headers.get("x-content-type-options"));
  step("helmet headers");

  r = await call("POST", "/api/auth/customer/register", { body: { name: "Weak", email: "weak@s3.local", phone: "9000000010", password: "weak", city: "Gorakhpur", area: "Civil Lines" } });
  assert.equal(r.status, 400); step("weak password rejected");

  r = await call("POST", "/api/auth/customer/register", { body: { name: "Cust", email: "cust@s3.local", phone: "9000000011", password: "cust-pass-123", city: "Gorakhpur", area: "Civil Lines", latitude: 26.7606, longitude: 83.3732 } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const custToken = r.data.token;
  r = await call("POST", "/api/auth/worker/register", { body: { name: "Work", email: "work@s3.local", phone: "9000000012", password: "work-pass-123", city: "Gorakhpur", area: "Civil Lines", skills: ["Plumber"], latitude: 26.761, longitude: 83.374 } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const workerToken = r.data.token; const workerId = r.data.worker.id;
  r = await call("POST", "/api/auth/admin/login", { body: { email: "admin@s3.local", password: "admin-pass-123" } });
  const adminToken = r.data.token;
  step("accounts ready");

  r = await upload(workerToken, "profile-photo", Buffer.from("%PDF-1.4 fake"), "id.pdf", "application/pdf");
  assert.equal(r.status, 400); step("PDF rejected as profile photo");
  r = await upload(workerToken, "profile-photo", PNG, "photo.png", "image/png");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.document.uploaded, true);
  assert.equal(r.data.document.storageKey, undefined);
  r = await upload(workerToken, "identity-document", PNG, "id.png", "image/png");
  assert.equal(r.status, 200);
  step("worker documents uploaded privately");

  let res = await fetch(`${base}/api/workers/documents/profile-photo`, { headers: { Authorization: `Bearer ${custToken}` } });
  assert.equal(res.status, 403);
  res = await fetch(`${base}/api/workers/documents/profile-photo`, { headers: { Authorization: `Bearer ${workerToken}` } });
  assert.equal(res.status, 200); assert.match(res.headers.get("content-type"), /image\/png/);
  res = await fetch(`${base}/api/admin/worker-verifications/${workerId}/documents/identity-document`, { headers: { Authorization: `Bearer ${adminToken}` } });
  assert.equal(res.status, 200);
  r = await call("GET", "/api/admin/worker-verifications?status=pending&page=1&limit=1", { token: adminToken });
  assert.equal(r.data.workers[0].documents.identityDocument.uploaded, true);
  assert.equal(JSON.stringify(r.data).includes("storageKey"), false);
  assert.equal(r.data.pagination.limit, 1);
  step("document access restricted to owner/admin");

  r = await call("PATCH", `/api/admin/worker-verifications/${workerId}`, { token: adminToken, body: { status: "approved" } });
  assert.equal(r.status, 200);
  await call("PATCH", "/api/workers/availability", { token: workerToken, body: { isAvailable: true } });

  // Outside customer booking blocked (Delhi coords)
  r = await call("POST", "/api/jobs", { token: custToken, body: { title: "Pipe repair", description: "Bathroom pipe is leaking", category: "Plumbing", requiredSkill: "Plumber", city: "Delhi", area: "CP", location: "CP Delhi", latitude: 28.6315, longitude: 77.2167, bookingType: "instant" } });
  assert.equal(r.status, 400); assert.equal(r.data.code, "OUTSIDE_SERVICE_AREA");
  step("outside-area customer booking rejected");

  // Worker outside: no dispatch / available jobs
  await call("PATCH", "/api/workers/location", { token: workerToken, body: { latitude: 28.6315, longitude: 77.2167 } });
  r = await call("POST", "/api/jobs", { token: custToken, body: { title: "Pipe repair", description: "Bathroom pipe is leaking", category: "Plumbing", requiredSkill: "Plumber", city: "Gorakhpur", area: "Civil Lines", location: "Civil Lines", latitude: 26.7606, longitude: 83.3732, bookingType: "instant" } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.job.status, "no_worker_found");
  r = await call("GET", "/api/jobs/available", { token: workerToken });
  assert.equal(r.data.code, "OUTSIDE_SERVICE_AREA"); assert.equal(r.data.count, 0);
  step("outside worker receives no dispatch");

  // Worker moves inside: eligible again for a new job
  await call("PATCH", "/api/workers/location", { token: workerToken, body: { latitude: 26.761, longitude: 83.374 } });
  r = await call("POST", "/api/jobs", { token: custToken, body: { title: "Tap repair", description: "Kitchen tap is leaking badly", category: "Plumbing", requiredSkill: "Plumber", city: "Gorakhpur", area: "Civil Lines", location: "Civil Lines", latitude: 26.7606, longitude: 83.3732, bookingType: "instant" } });
  assert.equal(r.status, 201);
  assert.equal(r.data.job.status, "searching");
  r = await call("GET", "/api/jobs/available?page=1&limit=1", { token: workerToken });
  assert.equal(r.data.count, 1); assert.equal(r.data.pagination.limit, 1);
  step("worker inside area eligible again + pagination");

  r = await call("GET", "/api/notifications?page=1&limit=2", { token: custToken });
  assert.equal(r.status, 200); assert.ok(r.data.notifications.length <= 2); assert.equal(r.data.pagination.limit, 2);
  r = await call("GET", "/api/admin/users?page=1&limit=2", { token: adminToken });
  assert.equal(r.data.users.length, 2); assert.ok(r.data.pagination.total >= 2);
  r = await call("GET", "/api/service-area?latitude=28.6315&longitude=77.2167");
  assert.equal(r.data.serviceArea.city, "Gorakhpur"); assert.equal(r.data.location.inside, false);
  step("pagination + service area API");

  // Forgot / reset
  const { devOutbox } = require("../services/emailService");
  const beforeCount = devOutbox.length;
  r = await call("POST", "/api/auth/forgot-password", { body: { role: "customer", email: "cust@s3.local" } });
  assert.equal(r.status, 200);
  assert.equal(JSON.stringify(r.data).includes(devOutbox.at(-1)?.token || "nope"), false);
  assert.equal(devOutbox.length, beforeCount + 1);
  const resetToken = devOutbox.at(-1).token;
  r = await call("POST", "/api/auth/reset-password", { body: { role: "customer", token: resetToken, password: "weak" } });
  assert.equal(r.status, 400);
  r = await call("POST", "/api/auth/reset-password", { body: { role: "customer", token: resetToken, password: "new-pass-456" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call("GET", "/api/jobs/my-jobs", { token: custToken });
  assert.equal(r.status, 401);
  r = await call("POST", "/api/auth/customer/login", { body: { email: "cust@s3.local", password: "new-pass-456" } });
  assert.equal(r.status, 200);
  step("password reset works and old session is invalid");

  // Rate limit on forgot-password (5/hour)
  let limited = false;
  for (let i = 0; i < 6; i += 1) {
    r = await call("POST", "/api/auth/forgot-password", { body: { role: "customer", email: "cust@s3.local" } });
    if (r.status === 429) { limited = true; break; }
  }
  assert.equal(limited, true);
  step("password reset rate limit triggers");
});
