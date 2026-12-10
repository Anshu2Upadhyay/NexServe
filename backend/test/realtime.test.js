/**
 * Realtime (Socket.IO) tests — in-memory Mongo, zero cost.
 * Covers: JWT handshake auth, dispatch:request to worker, job:assigned +
 * job:status to customer, worker:location -> customer with distance/ETA,
 * location privacy (non-assigned worker + after OTP rejected),
 * dispatch:cancelled on cancel, job:completed.
 * Run: npm test
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { io: ioClient } = require("socket.io-client");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-at-least-16-chars";
process.env.AI_SERVICE_URL = "http://127.0.0.1:9";

let mongod;
let server;
let base;
const sockets = [];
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

const connectSocket = (token) =>
  new Promise((resolve, reject) => {
    const socket = ioClient(base, {
      auth: token ? { token } : {},
      transports: ["websocket"],
      reconnection: false,
      timeout: 5000,
    });
    sockets.push(socket);
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });

const waitEvent = (socket, event, predicate = () => true, ms = 8000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timeout waiting for ${event}`)),
      ms
    );
    const handler = (payload) => {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.on(event, handler);
  });

const emitAck = (socket, event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, resolve));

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
    name: "RT Admin",
    email: "rt-admin@test.local",
    password: await bcrypt.hash("admin-pass-123", 10),
    role: "admin",
  });
  const app = require("../app");
  const { initSocket } = require("../realtime/socket");
  server = http.createServer(app);
  initSocket(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  for (const socket of sockets) socket.disconnect();
  const { closeSocket } = require("../realtime/socket");
  await closeSocket();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod?.stop();
});

test("socket handshake rejects missing/invalid JWT", async () => {
  await assert.rejects(connectSocket(null), /Authentication required/);
  await assert.rejects(connectSocket("not-a-token"), /Invalid or expired/);
  step("unauthenticated sockets rejected");
});

test("realtime dispatch, tracking, privacy and completion", async () => {
  // Accounts
  let r = await call("POST", "/api/auth/customer/register", {
    body: {
      name: "RT Customer", email: "rt-cust@test.local", phone: "9100000001",
      password: "cust-pass-123", city: "Gorakhpur", area: "Civil Lines",
      latitude: 26.7606, longitude: 83.3732,
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  r = await call("POST", "/api/auth/customer/login", {
    body: { email: "rt-cust@test.local", password: "cust-pass-123" },
  });
  const custToken = r.data.token;

  r = await call("POST", "/api/auth/worker/register", {
    body: {
      name: "RT Worker", email: "rt-work@test.local", phone: "9100000002",
      password: "work-pass-123", city: "Gorakhpur", area: "Civil Lines",
      skills: ["Plumber"], experience: 4, latitude: 26.765, longitude: 83.378,
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const workerId = r.data.worker.id;
  r = await call("POST", "/api/auth/worker/login", {
    body: { email: "rt-work@test.local", password: "work-pass-123" },
  });
  const workToken = r.data.token;

  // Dusra worker (privacy check ke liye)
  r = await call("POST", "/api/auth/worker/register", {
    body: {
      name: "RT Other", email: "rt-other@test.local", phone: "9100000003",
      password: "work-pass-123", city: "Gorakhpur", area: "Civil Lines",
      skills: ["Plumber"], experience: 1, latitude: 26.766, longitude: 83.379,
    },
  });
  const otherId = r.data.worker.id;
  r = await call("POST", "/api/auth/worker/login", {
    body: { email: "rt-other@test.local", password: "work-pass-123" },
  });
  const otherToken = r.data.token;

  r = await call("POST", "/api/auth/admin/login", {
    body: { email: "rt-admin@test.local", password: "admin-pass-123" },
  });
  const adminToken = r.data.token;
  for (const id of [workerId, otherId]) {
    r = await call("PATCH", `/api/admin/worker-verifications/${id}`, {
      token: adminToken, body: { status: "approved" },
    });
    assert.equal(r.status, 200);
  }
  for (const [token, lat, lng] of [
    [workToken, 26.765, 83.378],
    [otherToken, 26.766, 83.379],
  ]) {
    await call("PATCH", "/api/workers/location", {
      token, body: { latitude: lat, longitude: lng },
    });
    await call("PATCH", "/api/workers/availability", {
      token, body: { isAvailable: true },
    });
  }
  step("customer + 2 approved workers ready");

  const custSocket = await connectSocket(custToken);
  const workSocket = await connectSocket(workToken);
  const otherSocket = await connectSocket(otherToken);
  step("authenticated sockets connected");

  // Booking -> worker ko realtime dispatch request
  const dispatchPromise = waitEvent(workSocket, "dispatch:request");
  const searchingPromise = waitEvent(
    custSocket,
    "job:status",
    (p) => p.status === "searching"
  );
  r = await call("POST", "/api/jobs", {
    token: custToken,
    body: {
      title: "Plumbing service",
      description: "Bathroom pipe is leaking and needs repair",
      category: "Plumbing", requiredSkill: "Plumber",
      city: "Gorakhpur", area: "Civil Lines", location: "12 Civil Lines",
      latitude: 26.7606, longitude: 83.3732,
      urgency: "normal", bookingType: "instant",
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const jobId = r.data.job._id;
  const dispatch = await dispatchPromise;
  assert.equal(dispatch.jobId, jobId);
  assert.ok(dispatch.distance > 0 && dispatch.distance <= 8);
  assert.ok(dispatch.expiresAt);
  const searching = await searchingPromise;
  assert.equal(searching.jobId, jobId);
  assert.ok(!("otp" in (searching.job || {})), "OTP socket payload me nahi hona chahiye");
  step("dispatch:request worker ko, searching status customer ko");

  // Job room join ownership
  let ack = await emitAck(custSocket, "job:join", { jobId });
  assert.equal(ack.ok, true);
  ack = await emitAck(otherSocket, "job:join", { jobId });
  // Dusra worker bhi dispatched hai, isliye join allowed hai;
  // lekin location share sirf assigned worker kar sakta hai (neeche).
  assert.equal(ack.ok, true);
  step("job:join ownership check");

  // Accept -> customer ko assigned event, dusre worker ko dispatch cancelled
  const assignedPromise = waitEvent(custSocket, "job:assigned", (p) => p.jobId === jobId);
  const cancelledPromise = waitEvent(otherSocket, "dispatch:cancelled", (p) => p.jobId === jobId);
  r = await call("PATCH", `/api/jobs/${jobId}/accept`, { token: workToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const assigned = await assignedPromise;
  assert.equal(assigned.status, "accepted");
  await cancelledPromise;
  step("job:assigned customer ko, dispatch:cancelled dusre worker ko");

  // Privacy: non-assigned worker location share nahi kar sakta
  ack = await emitAck(otherSocket, "worker:location", {
    jobId, latitude: 26.764, longitude: 83.377,
  });
  assert.equal(ack.ok, false);
  step("non-assigned worker location blocked");

  // On-the-way + live location customer tak
  const onWayPromise = waitEvent(
    custSocket, "job:status", (p) => p.jobId === jobId && p.status === "on_the_way"
  );
  r = await call("PATCH", `/api/jobs/${jobId}/on-the-way`, { token: workToken, body: {} });
  assert.equal(r.status, 200);
  await onWayPromise;

  const locationPromise = waitEvent(custSocket, "worker:location", (p) => p.jobId === jobId);
  ack = await emitAck(workSocket, "worker:location", {
    jobId, latitude: 26.763, longitude: 83.376,
  });
  assert.equal(ack.ok, true, JSON.stringify(ack));
  const location = await locationPromise;
  assert.equal(location.latitude, 26.763);
  assert.ok(location.distanceKm > 0);
  assert.ok(location.etaMinutes >= 1);
  step("worker:location customer ko distance/ETA ke saath");

  // Throttle: turant dusra update throttled hoga
  ack = await emitAck(workSocket, "worker:location", {
    jobId, latitude: 26.762, longitude: 83.375,
  });
  assert.equal(ack.throttled, true);
  step("location throttle kaam kar raha hai");

  // Arrived -> OTP -> sharing band
  r = await call("GET", `/api/jobs/${jobId}`, { token: custToken });
  const otp = r.data.job.otp;
  assert.ok(otp);
  await call("PATCH", `/api/jobs/${jobId}/arrived`, { token: workToken, body: {} });
  const startedPromise = waitEvent(
    custSocket, "job:status", (p) => p.jobId === jobId && p.status === "in_progress"
  );
  r = await call("PATCH", `/api/jobs/${jobId}/verify-otp`, {
    token: workToken, body: { otp: String(otp) },
  });
  assert.equal(r.status, 200);
  await startedPromise;
  ack = await emitAck(workSocket, "worker:location", {
    jobId, latitude: 26.761, longitude: 83.374,
  });
  assert.equal(ack.ok, false, "OTP ke baad location sharing band honi chahiye");
  step("OTP verified, location sharing band");

  // Final price -> payment -> complete event
  await call("PATCH", `/api/jobs/${jobId}/final-price`, {
    token: workToken, body: { finalPrice: 450 },
  });
  const completedPromise = waitEvent(custSocket, "job:completed", (p) => p.jobId === jobId);
  r = await call("PATCH", `/api/jobs/${jobId}/complete`, {
    token: workToken, body: { notes: "Done" },
  });
  assert.equal(r.status, 200);
  const completed = await completedPromise;
  assert.equal(completed.status, "completed");
  assert.equal(completed.job.workerLiveLocation.latitude, null);
  step("job:completed customer ko, live location clear");
  r = await call("PATCH", `/api/jobs/${jobId}/payment`, { token: custToken, body: { paymentMethod: "cash" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call("PATCH", `/api/jobs/${jobId}/payment/confirm`, { token: workToken, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  step("cash payment confirmed by worker");
});
