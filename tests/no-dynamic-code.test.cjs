'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const app=fs.readFileSync('index.html','utf8');
assert.equal((app.match(/\beval\s*\(/g)||[]).length,0,'application must not call eval()');
assert.equal((app.match(/\bnew\s+Function\s*\(/g)||[]).length,0,'application must not construct dynamic functions');
assert.equal((app.match(/\bFunction\s*\(/g)||[]).length,0,'application must not invoke the Function constructor');
console.log('Application dynamic-code audit passed: no eval(), new Function(), or Function() calls.');
