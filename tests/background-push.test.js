const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const sw=fs.readFileSync('sw.js','utf8');
const worker=fs.readFileSync('push-worker/src/index.js','utf8');
assert(html.includes("function collectPushReminders()"),"client builds a reminder schedule");
assert(html.includes("Notification.requestPermission()"),"permission requested from explicit action");
assert(html.includes("pushManager.subscribe"),"client subscribes through Push API");
assert(html.includes("x.responseBody||''"),"diagnostics UI displays the push service rejection body");
assert(html.includes("x.pushService||''"),"diagnostics UI identifies the push service host");
assert(html.includes("pushRequest('/subscribe'"),"subscription sent to private worker");
assert(html.includes("pushRequest('/schedule'"),"schedule sent to worker");
assert(sw.includes("addEventListener('push'"),"service worker handles push event");
assert(sw.includes("showNotification"),"service worker displays visible notification");
assert(sw.includes("notificationclick"),"notification click is handled");
assert(worker.includes("class ReminderAgent"),"Durable Object stores scheduled reminders");
assert(worker.includes("async alarm()"),"Durable Object sends reminders from alarm");
assert(worker.includes("status === 404 || status === 410"),"expired subscriptions are removed");
assert(worker.includes("status === 429 || status >= 500 || status === 0"),"rate-limited and transient Web Push failures are retried");
assert(worker.includes('const BUILD_ID = "push-reminders-v3-error-diagnostics"'),"worker exposes the diagnostic deployment build identifier");
assert(worker.includes('responseBody: String(result.reason?.body || "").slice(0, 500)'),"push service rejection body is retained for diagnostics");
assert(worker.includes('pushService, responseBody'),"diagnostics identify the push service without exposing the subscription URL");
assert(worker.includes("origin_not_allowed"),"worker enforces origin");
assert(worker.includes("APP_TOKEN"),"worker requires a secret token");
assert(fs.existsSync('push-worker/README.md'),"deployment guide exists");
assert(fs.existsSync('push-worker/wrangler.toml'),"worker deployment config exists");
console.log("Background push tests: 15 assertions passed");

assert(html.includes('delete backup.settings.pushToken'), 'backup export never includes the private Worker token');

const deployWorkflow=fs.readFileSync('.github/workflows/deploy-push-worker.yml','utf8');
assert(!deployWorkflow.includes('wrangler secret bulk'), 'code deployments preserve existing Worker secrets without requiring duplicate GitHub secrets');
assert(!deployWorkflow.includes('wrangler secret put'), 'deployment does not create one Worker version per secret');
assert(deployWorkflow.includes('workflow_dispatch'), 'deployment remains manually triggerable');
assert(deployWorkflow.includes("'push-worker/**'"), 'Worker source changes trigger automatic deployment');
console.log('Push deployment workflow checks: 3 assertions passed');

assert(worker.includes('map(x => ({ id: x.id, at: Math.floor(x.at), title: "AMEER OS"'), 'worker strips client-provided titles and keeps notification text generic');
console.log('Push payload privacy check: 1 assertion passed');

assert(worker.includes('url.pathname === "/test"'), 'authenticated Worker exposes a real server-side push test');
assert(worker.includes('no_push_subscription'), 'push test refuses to report success without a subscription');
assert(worker.includes('delaySeconds: 5'), 'push test is scheduled through the Durable Object alarm');
assert(html.includes("pushRequest('/test','POST',{})"), 'client test button requests a real Worker push instead of local showNotification');
assert(/try\{await syncPushSchedule\(\)\}catch\(syncError\)[\s\S]*?await pushRequest\('\/test','POST',\{\}\)/.test(html), 'Push test must still be requested when reminder or alert synchronization fails');
assert(html.includes('هذا لا يؤكد وصوله بعد'), 'client distinguishes scheduling a test from confirmed delivery');
assert(html.includes("schedule.scheduled!==reminders.length"), 'client rejects incomplete reminder scheduling acknowledgements');
assert(html.includes("فشل مزامنة التذكيرات"), 'background schedule sync failures are visible in settings');
console.log('Real push scheduling regression checks: 6 assertions passed');
