// Push delivery diagnostics. Keep this module free of Node-only APIs so it runs in Cloudflare Workers.
const ALLOWED_STATUS = new Set([200, 201, 202, 400, 401, 403, 404, 405, 410, 413, 429, 500, 502, 503]);
const REDACTED = "[redacted]";

function redactText(value, maxLength = 500) {
  if (value == null) return null;
  let text = typeof value === "string" ? value : JSON.stringify(value);
  text = text
    .replace(/Bearer\s+[^\s"'<>]+/gi, "Bearer " + REDACTED)
    .replace(/(["']?(?:APP_?TOKEN|VAPID[_-]?(?:PRIVATE|PUBLIC)?[_-]?KEY|AUTHORIZATION|AUTH|SECRET|TOKEN|PRIVATE_KEY)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^,\s;}]+)/gi, (_match, key) => key + '"[redacted]"')
    .replace(/\b(?:APP_?TOKEN|VAPID[_-]?(?:PRIVATE|PUBLIC)?[_-]?KEY|AUTH|SECRET)\s*[=:]\s*[^\s"',;}]+/gi, REDACTED)
    .replace(/https?:\/\/[^\s"'<>]+/gi, REDACTED)
    .replace(/\b[A-Za-z0-9_+\/=.-]{32,}\b/g, REDACTED);
  return text.length > maxLength ? text.slice(0, maxLength) + "[truncated]" : text;
}

async function endpointFingerprint(endpoint) {
  if (typeof endpoint !== "string" || !endpoint) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest).slice(0, 6), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function makePushSuccessDiagnostic(endpoint, status = 201, now = Date.now()) {
  let pushService = "unknown";
  try { pushService = new URL(endpoint).hostname.slice(0, 80); } catch {}
  const numericStatus = Number(status);
  return {
    ts: now,
    status: ALLOWED_STATUS.has(numericStatus) ? numericStatus : 201,
    pushService,
    endpointFingerprint: await endpointFingerprint(endpoint),
    message: null,
    responseBody: null
  };
}

export async function makePushFailureDiagnostic(error, endpoint, now = Date.now()) {
  const rawStatus = Number(error?.statusCode ?? error?.status);
  let pushService = "unknown";
  try { pushService = new URL(endpoint).hostname.slice(0, 80); } catch {}
  let responseBody = null;
  if (error?.body != null) responseBody = redactText(error.body);
  else if (error?.responseBody != null) responseBody = redactText(error.responseBody);
  return {
    ts: now,
    status: ALLOWED_STATUS.has(rawStatus) ? rawStatus : null,
    pushService,
    endpointFingerprint: await endpointFingerprint(endpoint),
    message: redactText(error?.message || error, 300),
    responseBody
  };
}

export function sanitizePushRun(run) {
  if (!run || typeof run !== "object") return null;
  const safe = {
    state: typeof run.state === "string" ? run.state.slice(0, 30) : "unknown",
    startedAt: Number.isFinite(Number(run.startedAt)) ? Number(run.startedAt) : null,
    finishedAt: Number.isFinite(Number(run.finishedAt)) ? Number(run.finishedAt) : null,
    dueCount: Number.isFinite(Number(run.dueCount)) ? Number(run.dueCount) : 0,
    subscriptionCount: Number.isFinite(Number(run.subscriptionCount)) ? Number(run.subscriptionCount) : 0,
    delivered: Number.isFinite(Number(run.delivered)) ? Number(run.delivered) : 0,
    lastHttpStatus: ALLOWED_STATUS.has(Number(run.lastHttpStatus)) ? Number(run.lastHttpStatus) : null,
    failures: Array.isArray(run.failures) ? run.failures.filter(failure => failure && typeof failure === "object").slice(-10).map(failure => ({
      ts: Number.isFinite(Number(failure?.ts)) ? Number(failure.ts) : null,
      status: ALLOWED_STATUS.has(Number(failure?.status)) ? Number(failure.status) : null,
      pushService: typeof failure?.pushService === "string" ? failure.pushService.slice(0, 80) : "unknown",
      endpointFingerprint: typeof failure?.endpointFingerprint === "string" ? failure.endpointFingerprint.slice(0, 12) : null,
      message: redactText(failure?.message, 300),
      responseBody: redactText(failure?.responseBody, 500)
    })) : []
  };
  if (Number.isFinite(Number(run.scheduledAt))) safe.scheduledAt = Number(run.scheduledAt);
  if (typeof run.reminderId === "string") safe.reminderId = run.reminderId.slice(0, 100);
  return safe;
}

export function sanitizePushAttempt(attempt) {
  if (!attempt || typeof attempt !== "object") return null;
  const ts = Number(attempt.ts);
  if (!Number.isFinite(ts)) return null;
  const status = Number(attempt.status);
  return {
    ts,
    status: ALLOWED_STATUS.has(status) ? status : null,
    pushService: typeof attempt.pushService === "string" ? attempt.pushService.slice(0, 80) : "unknown",
    endpointFingerprint: typeof attempt.endpointFingerprint === "string" ? attempt.endpointFingerprint.slice(0, 12) : null,
    message: redactText(attempt.message, 300),
    responseBody: redactText(attempt.responseBody, 500)
  };
}

export async function appendPushAttempt(storage, attempt) {
  const stored = await storage.get("pushAttempts");
  const previous = Array.isArray(stored)
    ? stored.map(sanitizePushAttempt).filter(Boolean)
    : [];
  const safeAttempt = sanitizePushAttempt(attempt);
  if (!safeAttempt) {
    const cleaned = previous.slice(-10);
    if (Array.isArray(stored)) await storage.put("pushAttempts", cleaned);
    return cleaned;
  }
  const next = [...previous, safeAttempt].slice(-10);
  await storage.put("pushAttempts", next);
  return next;
}
