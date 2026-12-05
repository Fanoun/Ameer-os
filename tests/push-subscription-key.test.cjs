'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf('function base64UrlBytes(');
const end = html.indexOf('function collectPushReminders(', start);
assert(start >= 0 && end > start, 'push subscription helpers exist');
const api = new Function(html.slice(start, end) + ';return {base64UrlBytes,pushSubscriptionMatchesKey,ensurePushSubscription};')();
const key = Buffer.from([4, 1, 2, 3, 4, 5]).toString('base64url');
const matching = { options: { applicationServerKey: Uint8Array.from([4,1,2,3,4,5]).buffer } };
const mismatch = { options: { applicationServerKey: Uint8Array.from([4,1,2,3,4,6]).buffer } };
assert.equal(api.pushSubscriptionMatchesKey(matching, key), true, 'same VAPID public key reuses the existing subscription');
assert.equal(api.pushSubscriptionMatchesKey(mismatch, key), false, 'rotated VAPID public key is detected');
assert.equal(api.pushSubscriptionMatchesKey({ options: {} }, key), null, 'unavailable browser key metadata is treated as unknown, not mismatch');
(async () => {
  let unsubscribed = 0, subscribed = 0;
  const replacement = { toJSON: () => ({ endpoint: 'https://push.example/new' }) };
  const reg = { pushManager: {
    async getSubscription() { return mismatch; },
    async subscribe(options) { subscribed++; assert.deepEqual(Array.from(options.applicationServerKey), Array.from(api.base64UrlBytes(key))); return replacement; }
  }};
  mismatch.unsubscribe = async () => { unsubscribed++; return true; };
  const result = await api.ensurePushSubscription(reg, key);
  assert.equal(unsubscribed, 1, 'old VAPID subscription is explicitly revoked');
  assert.equal(subscribed, 1, 'new subscription is created with current VAPID public key');
  assert.equal(result, replacement, 'replacement subscription is returned for server registration');
  let unchangedSubscribe = 0;
  const sameReg = { pushManager: {
    async getSubscription() { return matching; },
    async subscribe() { unchangedSubscribe++; throw new Error('must not resubscribe'); }
  }};
  assert.equal(await api.ensurePushSubscription(sameReg, key), matching, 'matching subscription is retained');
  assert.equal(unchangedSubscribe, 0, 'matching key does not create duplicate subscription');
  console.log('Push VAPID subscription rotation tests passed: match, mismatch, replacement, and safe unknown handling.');
})().catch(error => { console.error(error); process.exitCode = 1; });
