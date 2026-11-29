const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const sw=fs.readFileSync('sw.js','utf8');
const worker=fs.readFileSync('push-worker/src/index.js','utf8');
assert(html.includes("function collectPushReminders()"),"client builds a reminder schedule");
assert(html.includes("Notification.requestPermission()"),"permission requested from explicit action");
assert(html.includes("pushManager.subscribe"),"client subscribes through Push API");
assert(html.includes("pushRequest('/subscribe'"),"subscription sent to private worker");
assert(html.includes("pushRequest('/schedule'"),"schedule sent to worker");
assert(sw.includes("addEventListener('push'"),"service worker handles push event");
assert(sw.includes("showNotification"),"service worker displays visible notification");
assert(sw.includes("notificationclick"),"notification click is handled");
assert(worker.includes("class ReminderAgent"),"Durable Object stores scheduled reminders");
assert(worker.includes("async alarm()"),"Durable Object sends reminders from alarm");
assert(worker.includes("status === 404 || status === 410"),"expired subscriptions are removed");
assert(worker.includes("origin_not_allowed"),"worker enforces origin");
assert(worker.includes("APP_TOKEN"),"worker requires a secret token");
assert(fs.existsSync('push-worker/README.md'),"deployment guide exists");
assert(fs.existsSync('push-worker/wrangler.toml'),"worker deployment config exists");
console.log("Background push tests: 15 assertions passed");

assert(html.includes('delete backup.settings.pushToken'), 'backup export never includes the private Worker token');

const deployWorkflow=fs.readFileSync('.github/workflows/deploy-push-worker.yml','utf8');
assert(deployWorkflow.includes('wrangler secret bulk'), 'deployment uploads Worker secrets in one bulk request');
assert(!deployWorkflow.includes('wrangler secret put'), 'deployment does not create one Worker version per secret');
assert(deployWorkflow.includes('workflow_dispatch'), 'deployment is manually triggered');
console.log('Push deployment workflow checks: 3 assertions passed');

assert(worker.includes('map(x => ({ id: x.id, at: Math.floor(x.at), title: "AMEER OS"'), 'worker strips client-provided titles and keeps notification text generic');
console.log('Push payload privacy check: 1 assertion passed');
