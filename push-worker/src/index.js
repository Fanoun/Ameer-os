import webpush from "web-push";
import { makePushFailureDiagnostic, makePushSuccessDiagnostic, sanitizePushRun, sanitizePushAttempt, appendPushAttempt } from "./push-diagnostics.mjs";

const APP_ORIGIN = "https://fanoun.github.io";
const BUILD_ID = "push-reminders-v4-diagnostic-ring-buffer";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
}
function decodeBase64Url(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function validateVapidKeyPair(env) {
  try {
    const publicBytes = decodeBase64Url(env.VAPID_PUBLIC_KEY);
    const privateBytes = decodeBase64Url(env.VAPID_PRIVATE_KEY);
    if (publicBytes.length !== 65 || publicBytes[0] !== 4 || privateBytes.length !== 32) return false;
    const x = bytesToBase64Url(publicBytes.slice(1, 33));
    const y = bytesToBase64Url(publicBytes.slice(33, 65));
    const d = bytesToBase64Url(privateBytes);
    const algorithm = { name: "ECDSA", namedCurve: "P-256" };
    const privateKey = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x, y, d, ext: true, key_ops: ["sign"] }, algorithm, false, ["sign"]);
    const publicKey = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x, y, ext: true, key_ops: ["verify"] }, algorithm, false, ["verify"]);
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, challenge);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, signature, challenge);
  } catch (_) {
    return false;
  }
}


function response(data, status = 200, origin = APP_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, "access-control-allow-origin": origin, "access-control-allow-methods": "GET,POST,DELETE,OPTIONS", "access-control-allow-headers": "content-type,authorization", "vary": "Origin" }
  });
}

function authorized(request, env) {
  const token = request.headers.get("authorization") || "";
  return Boolean(env.APP_TOKEN) && token === `Bearer ${env.APP_TOKEN}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") return response({ ok: true, service: "AMEER OS push", build: BUILD_ID });
    const origin = request.headers.get("origin") || "";
    if (origin !== APP_ORIGIN) return response({ error: "origin_not_allowed" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": APP_ORIGIN, "access-control-allow-methods": "GET,POST,DELETE,OPTIONS", "access-control-allow-headers": "content-type,authorization", "access-control-max-age": "86400", vary: "Origin" } });

    if (url.pathname === "/config" && request.method === "GET") {
      if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return response({ error: "push_not_configured" }, 503);
      const keyPairValid = await validateVapidKeyPair(env);
      return response({ publicKey: env.VAPID_PUBLIC_KEY, keyPairValid });
    }

    if (!authorized(request, env)) return response({ error: "unauthorized" }, 401);
    const id = env.REMINDER_AGENT.idFromName("ameer-os-single-install");
    const stub = env.REMINDER_AGENT.get(id);

    if (url.pathname === "/subscribe" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body?.endpoint || !body?.keys?.p256dh || !body?.keys?.auth || !String(body.endpoint).startsWith("https://")) return response({ error: "invalid_subscription" }, 400);
      return stub.fetch("https://agent/subscribe", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    }
    if (url.pathname === "/test" && request.method === "POST") {
      return stub.fetch("https://agent/test", { method: "POST", headers: JSON_HEADERS, body: "{}" });
    }
    if (url.pathname === "/diagnostics" && request.method === "GET") {
      return stub.fetch("https://agent/diagnostics", { method: "GET" });
    }
    if (url.pathname === "/schedule" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!Array.isArray(body?.reminders) || body.reminders.length > 200) return response({ error: "invalid_schedule" }, 400);
      const now = Date.now();
      const reminders = body.reminders.filter(x => x && typeof x.id === "string" && x.id.length <= 100 && Number.isFinite(x.at) && x.at > now && x.at < now + 400 * 86400000).map(x => ({ id: x.id, at: Math.floor(x.at), title: "AMEER OS", body: "لديك تذكير مستحق. افتح التطبيق لمراجعة التفاصيل." }));
      return stub.fetch("https://agent/schedule", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ reminders }) });
    }
    if (url.pathname === "/alerts" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!Array.isArray(body?.alerts) || body.alerts.length > 20) return response({ error: "invalid_alerts" }, 400);
      const alerts = body.alerts.filter(x => x && typeof x.id === "string" && /^[a-z0-9_-]{1,80}$/i.test(x.id) && ["urgent","high","warning"].includes(x.level) && typeof x.body === "string" && x.body.length <= 180).map(x => ({ id: x.id, level: x.level, body: x.body }));
      return stub.fetch("https://agent/alerts", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ alerts }) });
    }
    if (url.pathname === "/unsubscribe" && request.method === "POST") {
      return stub.fetch("https://agent/unsubscribe", { method: "POST", headers: JSON_HEADERS, body: "{}" });
    }
    return response({ error: "not_found" }, 404);
  }
};

export class ReminderAgent {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/subscribe" && request.method === "POST") {
      const sub = await request.json();
      const subscriptions = await this.ctx.storage.get("subscriptions") || [];
      const existingIndex = subscriptions.findIndex(x => x.endpoint === sub.endpoint);
      if (existingIndex >= 0) subscriptions[existingIndex] = sub;
      else subscriptions.push(sub);
      await this.ctx.storage.put("subscriptions", subscriptions.slice(-5));
      return response({ ok: true, subscriptions: Math.min(subscriptions.length, 5) });
    }
    if (url.pathname === "/diagnostics" && request.method === "GET") {
      const subscriptions = await this.ctx.storage.get("subscriptions") || [];
      const reminders = await this.ctx.storage.get("reminders") || [];
      const last = sanitizePushRun(await this.ctx.storage.get("lastPushRun") || null);
      const attempts = (await this.ctx.storage.get("pushAttempts") || []).slice(-10).map(sanitizePushAttempt).filter(Boolean);
      return response({ ok: true, subscriptionCount: subscriptions.length, pendingReminders: reminders.length, alarmScheduled: Boolean(await this.ctx.storage.getAlarm?.()), lastPushRun: last, pushAttempts: attempts });
    }
    if (url.pathname === "/test" && request.method === "POST") {
      const subscriptions = await this.ctx.storage.get("subscriptions") || [];
      if (!subscriptions.length) return response({ error: "no_push_subscription" }, 409);
      const reminders = await this.ctx.storage.get("reminders") || [];
      const test = { id: "push-test-" + Date.now(), at: Date.now() + 5000, title: "AMEER OS · اختبار الإشعارات", body: "وصل اختبار Push الحقيقي من Cloudflare Worker." };
      await this.ctx.storage.put("lastPushRun", { state: "scheduled", scheduledAt: Date.now(), subscriptionCount: subscriptions.length, reminderId: test.id });
      await this.ctx.storage.put("reminders", [...reminders, test].slice(-220));
      await this.setNextAlarm();
      return response({ ok: true, scheduled: true, delaySeconds: 5, subscriptionCount: subscriptions.length });
    }
    if (url.pathname === "/schedule" && request.method === "POST") {
      const { reminders } = await request.json();
      const existing = await this.ctx.storage.get("reminders") || [];
      const pendingRisks = existing.filter(x => String(x.id).startsWith("risk-") && x.at > Date.now());
      await this.ctx.storage.put("reminders", [...reminders, ...pendingRisks].slice(-220));
      await this.setNextAlarm();
      return response({ ok: true, scheduled: reminders.length });
    }
    if (url.pathname === "/alerts" && request.method === "POST") {
      const { alerts } = await request.json();
      const previous = await this.ctx.storage.get("activeAlerts") || {};
      const next = Object.fromEntries(alerts.map(x => [x.id, x]));
      const now = Date.now();
      const reminders = (await this.ctx.storage.get("reminders") || []).filter(x => {
        if (!String(x.id).startsWith("risk-") || x.at <= now) return true;
        const matching = alerts.find(alert => x.id === "risk-" + alert.id + "-" + alert.level);
        const previousAlert = matching && previous[matching.id];
        return Boolean(matching && previousAlert && previousAlert.level === matching.level && previousAlert.body === matching.body && x.body === matching.body);
      });
      for (const alert of alerts) {
        const old = previous[alert.id];
        if (!old || old.level !== alert.level || old.body !== alert.body) {
          reminders.push({ id: "risk-" + alert.id + "-" + alert.level, at: now + 5000, title: alert.level === "urgent" ? "AMEER OS · خطر مالي عاجل" : "AMEER OS · تنبيه مالي", body: alert.body });
        }
      }
      await this.ctx.storage.put("activeAlerts", next);
      await this.ctx.storage.put("reminders", reminders.slice(-220));
      await this.setNextAlarm();
      return response({ ok: true, active: alerts.length });
    }
    if (url.pathname === "/unsubscribe" && request.method === "POST") {
      await this.ctx.storage.deleteAll();
      return response({ ok: true });
    }
    return response({ error: "not_found" }, 404);
  }
  async setNextAlarm() {
    const reminders = await this.ctx.storage.get("reminders") || [];
    if (!reminders.length) { await this.ctx.storage.deleteAlarm(); return; }
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, Math.min(...reminders.map(x => x.at))));
  }
  async alarm() {
    const reminders = await this.ctx.storage.get("reminders") || [];
    const subscriptions = await this.ctx.storage.get("subscriptions") || [];
    const now = Date.now(), due = reminders.filter(x => x.at <= now), later = reminders.filter(x => x.at > now);
    if (!due.length) { await this.setNextAlarm(); return; }
    const run = { state: "sending", startedAt: now, dueCount: due.length, subscriptionCount: subscriptions.length, delivered: 0, failures: [] };
    await this.ctx.storage.put("lastPushRun", run);
    const dead = new Set();
    let retry = false;
    try {
      if (!subscriptions.length) throw new Error("no_push_subscription");
      webpush.setVapidDetails(this.env.VAPID_SUBJECT, this.env.VAPID_PUBLIC_KEY, this.env.VAPID_PRIVATE_KEY);
      for (const item of due) {
        const payload = JSON.stringify({ title: item.title, body: item.body, tag: `ameer-${item.id}`, data: { url: APP_ORIGIN + "/Ameer-os/" } });
        const results = await Promise.allSettled(subscriptions.map(sub => webpush.sendNotification(sub, payload, { TTL: 86400, urgency: "high" })));
        for (let i = 0; i < results.length; i++) {
          const result = results[i];
          if (result.status === "fulfilled") {
            run.delivered++;
            run.lastHttpStatus = result.value?.statusCode || 201;
            const success = await makePushSuccessDiagnostic(subscriptions[i]?.endpoint || "", run.lastHttpStatus);
            await appendPushAttempt(this.ctx.storage, success);
          } else {
            const endpoint = subscriptions[i]?.endpoint || "";
            const failure = await makePushFailureDiagnostic(result.reason, endpoint);
            run.failures.push(failure);
            await appendPushAttempt(this.ctx.storage, failure);
            const status = failure.status;
            const staleVapidSubscription = status === 400 && /BadJwtToken/i.test(String(failure.responseBody || failure.message || ""));
            if (status === 404 || status === 410 || staleVapidSubscription) dead.add(endpoint);
            else if (status === 429 || (status != null && status >= 500) || status == null) retry = true;
          }
        }
      }
      run.state = run.failures.length ? (run.delivered ? "partial" : "failed") : "delivered";
    } catch (error) {
      run.state = "failed";
      const failure = await makePushFailureDiagnostic(error, "");
      run.failures.push(failure);
      await appendPushAttempt(this.ctx.storage, failure);
      retry = true;
    }
    run.finishedAt = Date.now();
    await this.ctx.storage.put("lastPushRun", run);
    await this.ctx.storage.put("subscriptions", subscriptions.filter(x => !dead.has(x.endpoint)));
    await this.ctx.storage.put("reminders", retry ? [...later, ...due] : later);
    if (retry) await this.ctx.storage.setAlarm(Date.now() + 60000);
    else await this.setNextAlarm();
  }
}
