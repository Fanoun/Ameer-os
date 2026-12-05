'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const deploy = fs.readFileSync('.github/workflows/deploy-push-worker.yml', 'utf8');
const validate = fs.readFileSync('.github/workflows/validate-push-worker.yml', 'utf8');

assert.match(deploy, /name: Verify deployed Worker health and production VAPID key pair/);
assert.match(deploy, /PUSH_WORKER_URL: https:\/\/ameer-os\.nnpcvqrmsk\.workers\.dev/);
assert.match(deploy, /base \+ "\/health"/, 'post-deploy smoke check verifies the live Worker health endpoint');
assert.match(deploy, /base \+ "\/config"/, 'post-deploy smoke check reads the production VAPID configuration');
assert.match(deploy, /headers: \{ Origin: origin \}/, 'production config request uses the allowed GitHub Pages origin');
assert.match(deploy, /config\.keyPairValid !== true/, 'deployment fails if production VAPID keys do not match');
assert.match(deploy, /Production VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY do not form a valid P-256 key pair/);
assert.match(deploy, /\.github\/workflows\/deploy-push-worker\.yml/, 'workflow changes trigger the deployment workflow');
assert.match(validate, /tests\/push-production-smoke\.test\.cjs/);
assert.match(validate, /node tests\/push-production-smoke\.test\.cjs/);

console.log('Production Push smoke-check workflow contract: 10 assertions passed.');
