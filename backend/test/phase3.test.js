/**
 * Phase 3 test: Web Push subscription + send path, in-app chat
 * access control, support ticket flow, AI confidence fallback.
 * Zero cost: in-memory Mongo, fake push sender, AI service down.
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "phase3-test-secret-123456";
process.env.AI_SERVICE_URL = "http://127.0.0.1:9"; // AI down: keyword fallback must work
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.VAPID_PRIVATE_KEY;

let mongod, server, base, custToken, workToken, otherWorkToken, adminToken;
let customer, worker, otherWorker, job;
const step = (n) => console.log(`  ✓ ${n}`);
async function call(method, p, { token, body } = {}) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data };
}
const tokenFor = (id, role) => jwt.sign({ id: String(id), role, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });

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
  const Job = require("../models/Job");
  const hash = await bcrypt.hash("pass-12345", 10);
  customer = await User.create({ name: "Cust", email: "cust@phase3.local", phone: "9000000031", password: hash });
  worker = await Worker.create({
    name: "Work", email: "work@phase3.local", phone: "9000000032", password: hash,
    city: "Gorakhpur", area: "Civil Lines", skills: ["Plumber"], verificationStatus: "approved",
    location: { latitude: 26.761, longitude: 83.374, updatedAt: new Date() },
  });
  otherWorker = await Worker.create({
    name: "Other", email: "other@phase3.local", phone: "9000000033", password: hash,
    city: "Gorakhpur", area: "Civil Lines", skills: ["Electrician"], verificationStatus: "approved",
    location: { latitude: 26.762, longitude: 83.375, updatedAt: new Date() },
  });
  const admin = await Admin.create({ name: "Admin", email: "admin@phase3.local", password: hash, role: "admin" });
  custToken = tokenFor(customer._id, "customer");
  workToken = tokenFor(worker._id, "worker");
  otherWorkToken = tokenFor(otherWorker._id, "worker");
  adminToken = tokenFor(admin._id, "admin");
  job = await Job.create({
    customer: customer._id, title: "Plumbing service", description: "Bathroom pipe is leaking",
    category: "Plumbing", requiredSkill: "Plumber", city: "Gorakhpur", area: "Civil Lines",
    location: { latitude: 26.7606, longitude: 83.3732 }, bookingType: "instant",
    assignedWorker: worker._id, status: "on_the_way",
  });
  const app = require("../app");
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test("phase 3: push, chat, support, AI confidence", async () => {
  // Health includes DB status
  let r = await call("GET", "/health");
  assert.equal(r.status, 200);
  assert.equal(r.data.database, "connected");
  step("health reports database status");

  // Push config without VAPID keys: disabled gracefully
  r = await call("GET", "/api/push/config");
  assert.equal(r.data.configured, false);
  step("push config reports unconfigured without VAPID keys");

  // Save subscription + fake sender verifies send code path
  const subscription = {
    endpoint: "https://push.example.test/subscription-1",
    keys: { p256dh: "test-p256dh-key", auth: "test-auth-key" },
  };
  r = await call("POST", "/api/push/subscriptions", { token: custToken, body: { subscription } });
  assert.equal(r.status, 201);
  const pushService = require("../services/pushService");
  const sent = [];
  pushService._setSenderForTest(async (sub, payload) => { sent.push({ sub, payload }); });
  const result = await pushService.sendPushToUser("customer", customer._id, {
    title: "Worker assigned", body: "Your worker is on the way", url: `/customer/track/${job._id}`,
  });
  assert.equal(result.sent, 1);
  assert.equal(sent[0].payload.title, "Worker assigned");
  // Expired subscription (410) is cleaned up
  pushService._setSenderForTest(async () => { const e = new Error("gone"); e.statusCode = 410; throw e; });
  const expired = await pushService.sendPushToUser("customer", customer._id, { title: "x", body: "y" });
  assert.equal(expired.failed, 1);
  const PushSubscription = require("../models/PushSubscription");
  assert.equal(await PushSubscription.countDocuments({}), 0);
  pushService._setSenderForTest(null);
  step("push subscription saved, send path verified, expired subscription cleaned");

  // Unsubscribe endpoint
  await call("POST", "/api/push/subscriptions", { token: custToken, body: { subscription } });
  r = await call("DELETE", "/api/push/subscriptions", { token: custToken, body: { endpoint: subscription.endpoint } });
  assert.equal(r.status, 200);
  assert.equal(await PushSubscription.countDocuments({}), 0);
  step("push unsubscribe works");

  // Chat: customer and assigned worker can talk
  r = await call("POST", `/api/jobs/${job._id}/messages`, { token: custToken, body: { text: "I am near the main gate." } });
  assert.equal(r.status, 201);
  r = await call("POST", `/api/jobs/${job._id}/messages`, { token: workToken, body: { text: "Reaching in 5 minutes." } });
  assert.equal(r.status, 201);
  r = await call("GET", `/api/jobs/${job._id}/messages`, { token: custToken });
  assert.equal(r.data.messages.length, 2);
  assert.equal(r.data.canSend, true);
  assert.equal(r.data.unreadCount, 1);
  r = await call("PATCH", `/api/jobs/${job._id}/messages/read`, { token: custToken });
  assert.equal(r.status, 200);
  r = await call("GET", `/api/jobs/${job._id}/messages`, { token: custToken });
  assert.equal(r.data.unreadCount, 0);
  step("chat both ways with unread count and mark-read");

  // Chat access control: other worker blocked, admin read-only
  r = await call("GET", `/api/jobs/${job._id}/messages`, { token: otherWorkToken });
  assert.equal(r.status, 403);
  r = await call("POST", `/api/jobs/${job._id}/messages`, { token: otherWorkToken, body: { text: "hello" } });
  assert.equal(r.status, 403);
  r = await call("GET", `/api/admin/jobs/${job._id}/messages`, { token: adminToken });
  assert.equal(r.status, 200);
  assert.equal(r.data.messages.length, 2);
  assert.equal(r.data.canSend, false);
  step("chat access control: outsider blocked, admin read-only");

  // Chat read-only after completion
  const Job = require("../models/Job");
  await Job.findByIdAndUpdate(job._id, { status: "completed" });
  r = await call("POST", `/api/jobs/${job._id}/messages`, { token: custToken, body: { text: "thanks" } });
  assert.equal(r.status, 409);
  r = await call("GET", `/api/jobs/${job._id}/messages`, { token: custToken });
  assert.equal(r.data.readOnly, true);
  step("chat read-only after job ends");

  // Support ticket flow
  r = await call("POST", "/api/support", {
    token: custToken,
    body: { category: "quality", subject: "Pipe still leaking", message: "The leak came back after the visit.", jobId: String(job._id) },
  });
  assert.equal(r.status, 201);
  const ticketId = r.data.ticket._id;
  r = await call("GET", "/api/support/mine", { token: custToken });
  assert.equal(r.data.tickets.length, 1);
  r = await call("GET", "/api/admin/support?status=open", { token: adminToken });
  assert.equal(r.data.tickets.length, 1);
  r = await call("POST", `/api/support/${ticketId}/replies`, { token: adminToken, body: { text: "We will arrange a revisit." } });
  assert.equal(r.status, 201);
  assert.equal(r.data.ticket.status, "in_progress");
  r = await call("PATCH", `/api/admin/support/${ticketId}`, { token: adminToken, body: { status: "resolved" } });
  assert.equal(r.data.ticket.status, "resolved");
  r = await call("GET", "/api/notifications", { token: custToken });
  assert.ok(r.data.notifications.some((n) => n.type === "support"));
  // Other user cannot read the ticket
  r = await call("GET", `/api/support/${ticketId}`, { token: workToken });
  assert.equal(r.status, 403);
  step("support ticket create, admin reply, resolve, user notified");

  // AI confidence fallback (AI service is down)
  r = await call("POST", "/api/jobs/predict-category", {
    token: custToken, body: { description: "Bathroom pipe leak and tap is broken" },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.aiPrediction.category, "Plumbing");
  assert.equal(r.data.aiPrediction.source, "keyword-fallback");
  assert.ok(r.data.aiPrediction.confidence >= 0.6);
  r = await call("POST", "/api/jobs/predict-category", {
    token: custToken, body: { description: "Something is wrong at home, please help" },
  });
  assert.equal(r.data.aiPrediction.needsConfirmation, true);
  assert.ok(r.data.aiPrediction.confidence < 0.6);
  step("AI keyword fallback with confidence and confirmation flag");

  // Job create without category + low confidence asks for confirmation
  r = await call("POST", "/api/jobs", {
    token: custToken,
    body: {
      title: "Home help", description: "Something is wrong at home, please help",
      latitude: 26.7606, longitude: 83.3732, bookingType: "instant",
    },
  });
  assert.equal(r.status, 422);
  assert.equal(r.data.code, "CATEGORY_CONFIRMATION_REQUIRED");
  // Confirmed category proceeds
  r = await call("POST", "/api/jobs", {
    token: custToken,
    body: {
      title: "Home help", description: "Something is wrong at home, please help",
      category: "Other", categoryConfirmed: true,
      latitude: 26.7606, longitude: 83.3732, bookingType: "instant",
    },
  });
  assert.equal(r.status, 201);
  assert.ok("confidence" in r.data.aiPrediction);
  step("low-confidence booking requires category confirmation");

  // Admin AI dataset export
  r = await call("GET", "/api/admin/ai/dataset.csv", { token: adminToken });
  assert.equal(r.status, 200);
  assert.ok(r.data.raw.includes("description,category,requiredSkill,difficulty"));
  assert.ok(r.data.raw.includes("Bathroom pipe is leaking"));
  step("admin AI dataset CSV export");
});
