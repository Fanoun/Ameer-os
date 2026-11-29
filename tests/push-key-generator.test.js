const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const html = fs.readFileSync('push-worker/key-setup.html', 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>/);
assert(match, 'key generator page contains an executable script');

const elements = new Map();
for (const id of ['generate', 'status', 'results', 'pub', 'priv', 'token', 'subject']) {
  elements.set(id, {
    value: id === 'subject' ? 'mailto:owner@example.com' : '',
    hidden: id === 'results',
    textContent: '',
    handlers: {},
    addEventListener(name, callback) { this.handlers[name] = callback; },
    focus() {},
    select() {}
  });
}
const document = {
  getElementById(id) {
    if (!elements.has(id)) throw new Error('Unexpected element: ' + id);
    return elements.get(id);
  },
  querySelectorAll() { return []; }
};

(async () => {
  vm.runInNewContext(match[1], {
    document,
    crypto: webcrypto,
    atob,
    btoa,
    Uint8Array,
    Array,
    String,
    Error
  });

  const generate = elements.get('generate').handlers.click;
  assert.equal(typeof generate, 'function', 'generate button has a click handler');
  await generate();

  const publicKey = elements.get('pub').value;
  const privateKey = elements.get('priv').value;
  const appToken = elements.get('token').value;
  const publicBytes = Buffer.from(publicKey, 'base64url');
  const privateBytes = Buffer.from(privateKey, 'base64url');

  assert.equal(publicBytes.length, 65, 'VAPID public key is 65-byte uncompressed P-256 point');
  assert.equal(publicBytes[0], 4, 'VAPID public key uses uncompressed point prefix');
  assert.equal(privateBytes.length, 32, 'VAPID private scalar is 32 bytes');
  assert.match(appToken, /^[a-f0-9]{64}$/, 'APP_TOKEN is 32 random bytes encoded as hex');
  assert.equal(elements.get('results').hidden, false, 'generated keys become visible for copying');
  assert.match(elements.get('status').textContent, /على هذا الجهاز/, 'page confirms local generation');
  assert.equal(elements.get('subject').value, 'mailto:owner@example.com', 'VAPID contact remains user-editable');
  assert.doesNotMatch(match[1], /fetch\s*\(|XMLHttpRequest|WebSocket/, 'key generator contains no network API calls');

  console.log('Push key generator tests: 9 assertions passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
