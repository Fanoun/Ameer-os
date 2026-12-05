import { test } from "node:test";
import assert from "node:assert/strict";
import { makePushFailureDiagnostic, sanitizePushRun, appendPushAttempt } from "../src/push-diagnostics.mjs";

test("diagnostic captures status, service, body and endpoint fingerprint without raw endpoint", async () => {
  const endpoint = "https://fcm.googleapis.com/wp/VERY_PRIVATE_ENDPOINT";
  const diagnostic = await makePushFailureDiagnostic(Object.assign(new Error("BadJwtToken"), {
    statusCode: 400,
    body: '{"error":"InvalidAuthentication","detail":"Bearer super.secret.token","APP_TOKEN":"private-value"}'
  }), endpoint, 123);
  assert.equal(diagnostic.ts, 123);
  assert.equal(diagnostic.status, 400);
  assert.equal(diagnostic.pushService, "fcm.googleapis.com");
  assert.match(diagnostic.endpointFingerprint, /^[0-9a-f]{12}$/);
  const serialized = JSON.stringify(diagnostic);
  assert.ok(!serialized.includes("VERY_PRIVATE_ENDPOINT"));
  assert.ok(!serialized.includes("fcm.googleapis.com/wp"));
  assert.ok(!serialized.includes("super.secret.token"));
  assert.ok(!serialized.includes("private-value"));
  assert.ok(serialized.includes("InvalidAuthentication"));
});

test("legacy run is projected to an allowlisted diagnostic shape", () => {
  const safe = sanitizePushRun({
    state: "failed", startedAt: 1, finishedAt: 2, dueCount: 1, subscriptionCount: 1,
    delivered: 0, failures: [{ status: 400, message: "bad", responseBody: "bad", endpoint: "SECRET" }],
    secret: "DO_NOT_EXPOSE"
  });
  assert.equal(safe.state, "failed");
  assert.equal(safe.secret, undefined);
  assert.equal(safe.failures[0].endpoint, undefined);
});

test("attempt history retains only the latest ten entries", async () => {
  const values = new Map([["pushAttempts", Array.from({length: 10}, (_, i) => ({ts:i}))]]);
  const storage = {
    get: async key => values.get(key),
    put: async (key, value) => values.set(key, value)
  };
  const result = await appendPushAttempt(storage, {ts: 10});
  assert.equal(result.length, 10);
  assert.equal(result[0].ts, 1);
  assert.equal(result[9].ts, 10);
});

test("attempt history rejects invalid entries and sanitizes legacy stored entries", async () => {
  const values = new Map([["pushAttempts", [
    { ts: 1, status: 201, endpoint: "https://secret.example/private" },
    null,
    { ts: "not-a-time", status: 400, responseBody: "LEAK" }
  ]]]);
  const storage = {
    get: async key => values.get(key),
    put: async (key, value) => values.set(key, value)
  };
  const ignored = await appendPushAttempt(storage, null);
  assert.equal(ignored.length, 1);
  assert.equal(ignored[0].endpoint, undefined);
  assert.equal(values.get("pushAttempts")[0].endpoint, undefined);
  const appended = await appendPushAttempt(storage, { ts: 2, status: 400, responseBody: "Bearer secret.token.value" });
  assert.equal(appended.length, 2);
  assert.ok(!JSON.stringify(appended).includes("secret.token.value"));
});

test("legacy run drops null failure entries", () => {
  const safe = sanitizePushRun({ state: "failed", failures: [null, { ts: 1, status: 400 }] });
  assert.equal(safe.failures.length, 1);
  assert.equal(safe.failures[0].status, 400);
});
