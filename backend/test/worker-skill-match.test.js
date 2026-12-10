const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "test-secret-for-worker-skill-match";
process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
process.env.SERVICE_AREA_CITY = "Gorakhpur";
process.env.SERVICE_AREA_LAT = "26.7606";
process.env.SERVICE_AREA_LNG = "83.3732";
process.env.SERVICE_AREA_RADIUS_KM = "15";

let mongod, server, base;
async function call(method, p, { token, body } = {}) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

before(async () => {
  mongod = await MongoMemoryServer.create(process.env.MONGOD_PATH ? { binary: { systemBinary: process.env.MONGOD_PATH } } : undefined);
  process.env.MONGO_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  const Admin = require("../models/Admin");
  await Admin.create({ name: "Admin", email: "admin@skill.local", password: await bcrypt.hash("admin-pass-123", 10), role: "admin" });
  const app = require("../app");
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await mongod?.stop(); });

test("workers only receive jobs matching their own skill", async () => {
  let r = await call("POST", "/api/auth/customer/register", { body: { name: "Cust", email: "cust@skill.local", phone: "9000000021", password: "cust-pass-123", city: "Gorakhpur", area: "Civil Lines", latitude: 26.7606, longitude: 83.3732 } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const custToken = r.data.token;

  const workers = {};
  for (const [key, skill, phone] of [["plumber", "Plumber", "9000000022"], ["electrician", "Electrician", "9000000023"]]) {
    r = await call("POST", "/api/auth/worker/register", { body: { name: key, email: `${key}@skill.local`, phone, password: "work-pass-123", city: "Gorakhpur", area: "Civil Lines", skills: [skill], latitude: 26.761, longitude: 83.374 } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    workers[key] = { token: r.data.token, id: r.data.worker.id };
  }

  r = await call("POST", "/api/auth/admin/login", { body: { email: "admin@skill.local", password: "admin-pass-123" } });
  const adminToken = r.data.token;
  for (const w of Object.values(workers)) {
    r = await call("PATCH", `/api/admin/worker-verifications/${w.id}`, { token: adminToken, body: { status: "approved" } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await call("PATCH", "/api/workers/availability", { token: w.token, body: { isAvailable: true } });
  }

  r = await call("POST", "/api/jobs", { token: custToken, body: { title: "Pipe repair", description: "Bathroom pipe is leaking", category: "Plumbing", requiredSkill: "Plumber", city: "Gorakhpur", area: "Civil Lines", location: "Civil Lines", latitude: 26.7606, longitude: 83.3732, bookingType: "instant" } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const plumbingJobId = String(r.data.job._id || r.data.job.id);

  // Matching worker sees it on both worker job endpoints.
  for (const path of ["/api/jobs/available", "/api/workers/jobs/search"]) {
    r = await call("GET", path, { token: workers.plumber.token });
    assert.ok(r.data.jobs.some((j) => String(j._id || j.id) === plumbingJobId), `${path} should show plumbing job to plumber`);
  }
  // Non-matching worker does not — even if they try to browse by category.
  for (const path of ["/api/jobs/available", "/api/workers/jobs/search?category=Plumbing", "/api/workers/jobs/search?skill=Plumber"]) {
    r = await call("GET", path, { token: workers.electrician.token });
    assert.equal(r.data.jobs.some((j) => String(j._id || j.id) === plumbingJobId), false, `${path} must not show plumbing job to electrician`);
  }
  console.log("  ✓ skill-matched jobs only; category browsing cannot widen results");
});
