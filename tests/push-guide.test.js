const assert = require('node:assert/strict');
const fs = require('node:fs');

const guide = fs.readFileSync('push-worker/index.html', 'utf8');
const wrangler = fs.readFileSync('push-worker/wrangler.toml', 'utf8');
const config = fs.readFileSync('_config.yml', 'utf8');

assert(guide.includes('Cloudflare Workers & Pages'), 'guide uses the official Cloudflare GitHub integration');
assert(guide.includes('Only select repositories'), 'guide restricts GitHub App access to selected repositories');
assert(guide.includes('Fanoun/Ameer-os'), 'guide identifies the exact repository');
assert(guide.includes('Root directory') && guide.includes('push-worker'), 'guide configures the Worker monorepo root');
assert(guide.includes('npx wrangler deploy --config wrangler.toml'), 'guide provides the correct deploy command');
assert(guide.includes('{{ site.PUSH_WORKER_ORIGIN }}'), 'guide renders the canonical Worker origin from Jekyll config');
assert(config.includes('PUSH_WORKER_ORIGIN: "https://ameer-os.nnpcvqrmsk.workers.dev"'), 'the exact Worker origin is defined once in Jekyll config');
assert(guide.includes('PUSH_WORKER_ORIGIN') && guide.includes('validPushWorkerBase()'), 'guide explains how to coordinate an origin change');
assert(wrangler.includes('name = "ameer-os-push"'), 'guide Worker name matches Wrangler configuration');
for (const name of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'APP_TOKEN']) {
  assert(guide.includes(name), 'guide includes runtime secret ' + name);
}
assert(!guide.includes('CLOUDFLARE_API_TOKEN'), 'primary guide does not ask user to create or copy a Cloudflare API token');
assert(!guide.includes('CLOUDFLARE_ACCOUNT_ID'), 'primary guide does not ask user to copy an account ID');

console.log('Phone setup guide tests: 12 assertions passed');
