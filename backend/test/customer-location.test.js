const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "test-secret-for-customer-location-123";
process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
process.env.REVERSE_GEOCODE = "off"; // offline: server falls back to service-area city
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
  const app = require("../app");
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await mongod?.stop(); });

test("customer never types area: register + book from detected coordinates only", async () => {
  // Register with no city/area at all.
  let r = await call("POST", "/api/auth/customer/register", {
    body: { name: "Cust", email: "cust@loc.local", phone: "9000000031", password: "cust-pass-123" },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const token = r.data.token;

  // Book inside the service area with coordinates only (+ optional landmark).
  // Client-sent city/area text must be ignored by the server.
  r = await call("POST", "/api/jobs", {
    token,
    body: {
      title: "Pipe repair", description: "Bathroom pipe is leaking",
      category: "Plumbing", requiredSkill: "Plumber",
      city: "FakeCity", area: "FakeArea",
      landmark: "House 12, near main gate",
      latitude: 26.7606, longitude: 83.3732, bookingType: "instant",
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.job.city, "Gorakhpur", "city derived server-side, not from client text");
  assert.notEqual(r.data.job.area, "FakeArea");
  assert.ok(r.data.job.address.includes("House 12"), "landmark kept in address");

  // Outside the service area (Delhi): clear not-available message.
  r = await call("POST", "/api/jobs", {
    token,
    body: {
      title: "Pipe repair", description: "Bathroom pipe is leaking",
      category: "Plumbing", requiredSkill: "Plumber",
      latitude: 28.6315, longitude: 77.2167, bookingType: "instant",
    },
  });
  assert.equal(r.status, 400, JSON.stringify(r.data));
  assert.equal(r.data.code, "OUTSIDE_SERVICE_AREA");
  assert.equal(r.data.message, "NexServe is not available in your area yet.");
  console.log("  ✓ no typed area; server derives place; outside area rejected");
});
