import assert from "node:assert/strict";
import { createRequire } from "node:module";
const requireFromWorker = createRequire(new URL("../push-worker/package.json", import.meta.url));
const webpush = requireFromWorker("web-push");
import worker, { ReminderAgent } from "../push-worker/src/index.js";

const APP_ORIGIN = "https://fanoun.github.io";
const values = new Map();
let alarmAt = null;
const storage = {
  async get(key) { return values.get(key); },
  async put(key, value) { values.set(key, structuredClone(value)); },
  async deleteAll() { values.clear(); },
  async setAlarm(value) { alarmAt = value; },
  async deleteAlarm() { alarmAt = null; }
};
const ctx = { storage };
const env = {
  APP_TOKEN: "x".repeat(48),
  VAPID_SUBJECT: "mailto:test@example.com",
  VAPID_PUBLIC_KEY: "test-public",
  VAPID_PRIVATE_KEY: "test-private"
};
const agent = new ReminderAgent(ctx, env);
const { publicKey: validVapidPublic, privateKey: validVapidPrivate } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const exportedPublic = new Uint8Array(await crypto.subtle.exportKey("raw", validVapidPublic));
const privateJwk = await crypto.subtle.exportKey("jwk", validVapidPrivate);
const toBase64Url = bytes => Buffer.from(bytes).toString("base64url");
const validEnv = { ...env, VAPID_PUBLIC_KEY: toBase64Url(exportedPublic), VAPID_PRIVATE_KEY: privateJwk.d };
const configResponse = await worker.fetch(new Request("https://worker/config", { headers: { origin: APP_ORIGIN } }), validEnv, {});
assert.equal(configResponse.status, 200);
assert.equal((await configResponse.json()).keyPairValid, true, "config validates a matching VAPID P-256 key pair");
const secondPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const secondPrivateJwk = await crypto.subtle.exportKey("jwk", secondPair.privateKey);
const mismatchedEnv = { ...validEnv, VAPID_PRIVATE_KEY: secondPrivateJwk.d };
const mismatchResponse = await worker.fetch(new Request("https://worker/config", { headers: { origin: APP_ORIGIN } }), mismatchedEnv, {});
assert.equal((await mismatchResponse.json()).keyPairValid, false, "config rejects two individually valid but mismatched VAPID keys");

const subscription = {
  endpoint: "https://push.example.test/subscription",
  keys: { p256dh: "test-p256dh", auth: "test-auth" }
};

const noSubscription = await agent.fetch(new Request("https://agent/test", { method: "POST" }));
assert.equal(noSubscription.status, 409, "test endpoint must reject missing subscriptions");

const subscribe = await agent.fetch(new Request("https://agent/subscribe", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(subscription)
}));
assert.equal(subscribe.status, 200);
assert.equal((await subscribe.json()).ok, true);
const rotatedSubscription = { ...subscription, keys: { p256dh: "rotated-p256dh", auth: "rotated-auth" } };
const replaceSubscription = await agent.fetch(new Request("https://agent/subscribe", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(rotatedSubscription)
}));
assert.equal(replaceSubscription.status, 200);
assert.equal((await storage.get("subscriptions")).length, 1, "same endpoint replaces rather than duplicates its stored subscription");
assert.equal((await storage.get("subscriptions"))[0].keys.p256dh, "rotated-p256dh", "rotated encryption keys replace stale keys for the same endpoint");

const scheduled = await agent.fetch(new Request("https://agent/test", { method: "POST" }));
const diagnosticsBefore = await agent.fetch(new Request("https://agent/diagnostics"));
assert.equal((await diagnosticsBefore.json()).lastPushRun.state, "scheduled");
const scheduledBody = await scheduled.json();
assert.equal(scheduled.status, 200);
assert.equal(scheduledBody.scheduled, true);
assert.equal(scheduledBody.delaySeconds, 5);
const reminders = await storage.get("reminders");
assert.equal(reminders.length, 1);
assert.match(reminders[0].id, /^push-test-/);
assert.ok(reminders[0].at > Date.now());
assert.equal(alarmAt, reminders[0].at, "Durable Object alarm must target the test reminder");

const stub = {
  async fetch(url, init) {
    return agent.fetch(new Request(url, init));
  }
};
const workerEnv = {
  ...env,
  REMINDER_AGENT: {
    idFromName(name) { assert.equal(name, "ameer-os-single-install"); return "agent-id"; },
    get(id) { assert.equal(id, "agent-id"); return stub; }
  }
};
const health = await worker.fetch(new Request("https://worker.test/health"), workerEnv);
assert.equal(health.status, 200, "health endpoint must be externally verifiable without a browser Origin header");
assert.equal((await health.json()).build, "push-reminders-v4-diagnostic-ring-buffer");

const rejectedOrigin = await worker.fetch(new Request("https://worker.test/test", {
  method: "POST",
  headers: { origin: "https://attacker.example", authorization: "Bearer " + env.APP_TOKEN, "content-type": "application/json" },
  body: "{}"
}), workerEnv);
assert.equal(rejectedOrigin.status, 403, "Worker must reject requests from untrusted origins");

const unauthorized = await worker.fetch(new Request("https://worker.test/test", {
  method: "POST",
  headers: { origin: APP_ORIGIN, "content-type": "application/json" },
  body: "{}"
}), workerEnv);
assert.equal(unauthorized.status, 401, "test route must require APP_TOKEN");

const authorized = await worker.fetch(new Request("https://worker.test/test", {
  method: "POST",
  headers: { origin: APP_ORIGIN, authorization: "Bearer " + env.APP_TOKEN, "content-type": "application/json" },
  body: "{}"
}), workerEnv);
assert.equal(authorized.status, 200, "authenticated Worker route must forward the real test");
assert.equal((await authorized.json()).scheduled, true);

let sent = [];
webpush.setVapidDetails = () => {};
webpush.sendNotification = async (sub, payload, options) => {
  sent.push({ sub, payload: JSON.parse(payload), options });
  return { statusCode: 201 };
};
let pending = await storage.get("reminders");
pending = pending.map(item => ({ ...item, at: Date.now() - 1 }));
await storage.put("reminders", pending);
await agent.alarm();
assert.equal(sent.length, 2, "alarm must send each due test reminder to the stored subscription");
assert.ok(sent.every(item => item.sub.endpoint === subscription.endpoint));
assert.ok(sent.every(item => item.payload.title.startsWith("AMEER OS")));
assert.ok(sent.every(item => item.options.TTL === 86400));
assert.deepEqual(await storage.get("reminders"), [], "successfully delivered reminders must be removed");
assert.equal(alarmAt, null, "alarm must be cleared when no reminders remain");
const deliveredDiagnostics = await (await agent.fetch(new Request("https://agent/diagnostics"))).json();
assert.equal(deliveredDiagnostics.lastPushRun.state, "delivered");
assert.equal(deliveredDiagnostics.lastPushRun.delivered, 2);

await storage.put("reminders", [{ id: "retry-429", at: Date.now() - 1, title: "AMEER OS", body: "retry" }]);
webpush.sendNotification = async () => { const error = new Error("rate limited"); error.statusCode = 429; throw error; };
await agent.alarm();
assert.equal((await storage.get("reminders")).length, 1, "HTTP 429 must retain due reminders for retry");
assert.ok(alarmAt > Date.now(), "HTTP 429 must schedule a retry alarm");

webpush.sendNotification = async () => ({ statusCode: 201 });
pending = await storage.get("reminders");
await storage.put("reminders", pending.map(item => ({ ...item, at: Date.now() - 1 })));
await agent.alarm();
assert.deepEqual(await storage.get("reminders"), [], "successful retry must clear the reminder");

await storage.put("reminders", [{ id: "diagnostic-400", at: Date.now() - 1, title: "AMEER OS", body: "diagnostic" }]);
webpush.sendNotification = async () => {
  const error = new Error("Received unexpected response code");
  error.statusCode = 400;
  error.body = JSON.stringify({ code: 400, message: "BadJwtToken" });
  throw error;
};
await agent.alarm();
const failedDiagnostics = await (await agent.fetch(new Request("https://agent/diagnostics"))).json();
assert.equal(failedDiagnostics.lastPushRun.failures[0].status, 400);
assert.equal(failedDiagnostics.lastPushRun.failures[0].pushService, "push.example.test");
assert.equal(failedDiagnostics.lastPushRun.failures[0].responseBody, JSON.stringify({ code: 400, message: "BadJwtToken" }));
assert.equal(failedDiagnostics.pushAttempts.at(-1).status, 400, "failed delivery must be retained in the bounded diagnostic history");
assert.match(failedDiagnostics.pushAttempts.at(-1).endpointFingerprint, /^[0-9a-f]{12}$/);
assert.equal(failedDiagnostics.pushAttempts.at(-1).endpoint, undefined, "raw endpoint must never be exposed in diagnostics");
assert.equal((await storage.get("subscriptions")).length, 0, "a BadJwtToken response invalidates the stale VAPID subscription");
assert.ok(failedDiagnostics.pushAttempts.some(attempt => attempt.status === 201), "successful deliveries must also be recorded");

console.log("Push Worker runtime tests: route auth, subscription, alarm scheduling, Web Push delivery, retries, and sanitized 400 diagnostics passed");
