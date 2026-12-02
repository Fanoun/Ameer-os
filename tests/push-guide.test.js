const assert = require('node:assert/strict');
const fs = require('node:fs');

const guide = fs.readFileSync('push-worker/index.html', 'utf8');
const wrangler = fs.readFileSync('push-worker/wrangler.toml', 'utf8');

assert(guide.includes('Cloudflare Workers & Pages'), 'guide uses the official Cloudflare GitHub integration');
assert(guide.includes('Only select repositories'), 'guide restricts GitHub App access to selected repositories');
assert(guide.includes('Fanoun/Ameer-os'), 'guide identifies the exact repository');
assert(guide.includes('Root directory') && guide.includes('push-worker'), 'guide configures the Worker monorepo root');
assert(guide.includes('npx wrangler deploy --config wrangler.toml'), 'guide provides the correct deploy command');
assert(wrangler.includes('name = "ameer-os"'), 'guide Worker name matches Wrangler configuration');
assert(wrangler.includes('[[previews.durable_objects.bindings]]') && wrangler.includes('class_name = "ReminderAgent"'), 'Worker Preview has its own Durable Object binding');
for (const name of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'APP_TOKEN']) {
  assert(guide.includes(name), 'guide includes runtime secret ' + name);
}
assert(!guide.includes('CLOUDFLARE_API_TOKEN'), 'primary guide does not ask user to create or copy a Cloudflare API token');
assert(!guide.includes('CLOUDFLARE_ACCOUNT_ID'), 'primary guide does not ask user to copy an account ID');

console.log('Phone setup guide tests: 12 assertions passed');
